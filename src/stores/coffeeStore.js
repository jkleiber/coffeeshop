import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { db } from '../firebase'
import { 
  collection, addDoc, updateDoc, deleteDoc, getDoc, setDoc, doc, onSnapshot, query, orderBy, where, increment 
} from 'firebase/firestore'
import { DEFAULT_MODIFIER_GROUPS, ALL_TEMPS } from '../modifiers'
import { callApi } from '../api'
import { priceCart, orderTotals, setItemFree } from '../pricing'
import { useToastStore } from './toastStore'

export const useCoffeeStore = defineStore('coffee', () => {
  // 1. Menu (stored in the Firestore 'menu' collection, managed by admins)
  // Each doc: { name, price, description, status, modifiers: ['milk', 'syrup', ...], sortOrder }
  // (modifier keys refer to the admin-configured option groups, see src/modifiers.js)
  // status: 'listed' (orderable), 'soldOut' (shown but can't be ordered) or 'unlisted' (hidden)
  // temps: which of 'hot' / 'iced' the drink can be served (at least one)
  // slow: true for drinks that take longer to make (flagged to customers and the kitchen)
  const DEFAULT_MENU = [
    { name: 'Americano', price: 4.00, description: 'Espresso topped with hot water.', status: 'listed', modifiers: ['syrup'], temps: ['hot', 'iced'], sortOrder: 0 },
    { name: 'Latte', price: 4.00, description: 'Espresso with steamed milk and a light layer of foam.', status: 'listed', modifiers: ['milk', 'syrup'], temps: ['hot', 'iced'], sortOrder: 1 },
  ]

  // Every drink, including unlisted ones (for the admin page)
  const allDrinks = ref([])
  const menuLoaded = ref(false)

  const menuCollection = collection(db, 'menu')
  onSnapshot(query(menuCollection, orderBy('sortOrder')), (snapshot) => {
    allDrinks.value = snapshot.docs.map(d => {
      const data = d.data()
      // Drinks saved before `modifiers` existed only had a hasMilkOptions flag
      const modifiers = data.modifiers ?? (data.hasMilkOptions ? ['milk'] : [])
      // ...and before `status` existed only had an `available` flag
      const status = data.status ?? (data.available === false ? 'unlisted' : 'listed')
      // Drinks saved before `temps` existed could be ordered hot or iced
      const temps = Array.isArray(data.temps) && data.temps.length ? data.temps : [...ALL_TEMPS]
      return { id: d.id, ...data, modifiers, status, temps, slow: data.slow === true }
    })
    menuLoaded.value = true
  }, (error) => {
    console.error("Menu Listen Error:", error)
  })

  // Drink option groups admins have configured (settings/modifiers: { groups: [...] })
  const modifierGroups = ref(DEFAULT_MODIFIER_GROUPS.map(g => ({ ...g, choices: [...g.choices] })))
  const modifiersRef = doc(db, 'settings', 'modifiers')
  onSnapshot(modifiersRef, (snap) => {
    if (snap.exists() && Array.isArray(snap.data().groups)) modifierGroups.value = snap.data().groups
  }, (error) => {
    console.error("Modifier Groups Listen Error:", error)
  })

  const setModifierGroups = async (groups) => {
    await setDoc(modifiersRef, { groups })
  }

  const groupByKey = (key) => modifierGroups.value.find(g => g.key === key)

  // What customers see: listed and sold-out drinks (sold-out ones can't be ordered)
  const menu = computed(() => allDrinks.value.filter(d => d.status !== 'unlisted'))

  const isOrderable = (drinkId) => allDrinks.value.some(d => d.id === drinkId && d.status === 'listed')

  // Cart items whose drink has since sold out or been unlisted
  const unorderableCartItems = computed(() => cart.value.filter(item => !isOrderable(item.id)))

  const addDrink = async (drink) => {
    const nextOrder = allDrinks.value.reduce((max, d) => Math.max(max, d.sortOrder ?? 0), -1) + 1
    await addDoc(menuCollection, { status: 'listed', modifiers: [], temps: [...ALL_TEMPS], slow: false, ...drink, sortOrder: nextOrder })
  }

  const updateDrink = async (drinkId, changes) => {
    await updateDoc(doc(db, 'menu', drinkId), changes)
  }

  const deleteDrink = async (drinkId) => {
    await deleteDoc(doc(db, 'menu', drinkId))
  }

  const seedDefaultMenu = async () => {
    await Promise.all(DEFAULT_MENU.map(d => addDoc(menuCollection, d)))
  }

  // 2. Orders State
  const orders = ref([])

  // REALTIME LISTENER
  // This connects to the 'orders' collection in Firestore
  // and updates the local 'orders' array whenever the DB changes.
  let unsubscribe = null
  const listenToOrders = () => {
    // Prevent multiple listeners from running at once
    if (unsubscribe) unsubscribe()

    const q = query(collection(db, "orders"), orderBy("createdAt", "desc"));
    
    unsubscribe = onSnapshot(q, (snapshot) => {
      // This is the magic part: snapshot.docChanges() 
      // ensures we react to specific changes
      orders.value = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }))
    }, (error) => {
      console.error("Firestore Listen Error:", error)
    })
  }

  // Customers only see their own orders: every order of a signed-in customer
  // (including phone guests), plus one tracked order by id for name-only guests.
  const myOrders = ref([])
  let unsubscribeMine = null
  const listenToMyOrders = (uid) => {
    if (unsubscribeMine) unsubscribeMine()
    unsubscribeMine = null
    myOrders.value = []
    if (!uid) return
    // Sorted here rather than in the query, which would need a composite index
    unsubscribeMine = onSnapshot(query(collection(db, 'orders'), where('user_id', '==', uid)), (snapshot) => {
      myOrders.value = snapshot.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.createdAt - a.createdAt)
    }, (error) => {
      console.error("My Orders Listen Error:", error)
    })
  }

  const trackedOrder = ref(null)
  let unsubscribeTracked = null
  const trackOrder = (orderId) => {
    if (unsubscribeTracked) unsubscribeTracked()
    unsubscribeTracked = null
    trackedOrder.value = null
    if (!orderId) return
    unsubscribeTracked = onSnapshot(doc(db, 'orders', orderId), (snap) => {
      trackedOrder.value = snap.exists() ? { id: snap.id, ...snap.data() } : null
    }, (error) => {
      console.error("Order Tracking Error:", error)
    })
  }

  // Store open/close status
  const isStoreOpen = ref(true);
  // Admin switches for text features (see api/_lib/features.js). Missing = off.
  const features = ref({ phoneSignIn: false, readyTexts: false });
  // The shop's Venmo username, for "Pay with Venmo" (set on Settings); '' = no Venmo
  const venmoHandle = ref('');
  const openedAt = ref(null); // when staff last opened the shop (ms)

  const initStoreStatus = () => {
    const storeRef = doc(db, 'settings', 'store');
    onSnapshot(storeRef, (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        isStoreOpen.value = data.isOpen;
        features.value = { phoneSignIn: data.phoneSignIn === true, readyTexts: data.readyTexts === true };
        venmoHandle.value = typeof data.venmoHandle === 'string' ? data.venmoHandle : '';
        openedAt.value = typeof data.openedAt === 'number' ? data.openedAt : null;
      }
    });
  };

  // Call it immediately
  initStoreStatus();

  // Cart tracking
  const cart = ref([])

  // This function takes the configured drink from the modal and saves it
  const addToCart = (configuredItem) => {
    // We add a unique 'cartId' just in case the customer wants 
    // to remove one specific Latte out of two.
    cart.value.push({
      ...configuredItem,
      cartId: Date.now() + Math.random()
    })
  }

  const removeFromCart = (index) => {
    cart.value.splice(index, 1)
  }

  const clearCart = () => {
    cart.value = []
  }

  // 3. Actions
  // notifySms: text the customer's verified phone when the order is ready
  // promoCode: a code the customer applied (the rules check it matches the
  // shop's); paymentMethod: 'cash' or 'venmo', or 'none' when nothing is owed
  const placeOrder = async (items, customerName, customerUid, { notifySms = false, promoCode = null, paymentMethod = 'cash' } = {}) => {
    const unavailable = items.filter(item => !isOrderable(item.id))
    if (unavailable.length) {
      throw new Error(`No longer available: ${unavailable.map(i => i.name).join(', ')}. Remove it from your cart to order.`)
    }

    // Guests have no user doc (customerUid is null), so they get no punch card
    let drinkCount = null;
    if (customerUid) {
      const userRef = await getDoc(doc(db, 'users', customerUid));
      drinkCount = userRef.exists() ? (userRef.data().drinkCount ?? 0) : 0;
    }

    const { lines, total, promoApplied } = priceCart(items, drinkCount, { promo: !!promoCode })
    const pricedItems = items.map((item, i) => ({
      ...item,
      basePrice: lines[i].base,
      price: lines[i].price,
      ...(lines[i].freeReason && { freeReason: lines[i].freeReason }),
    }))

    const newOrder = {
      customerName,
      user_id: customerUid,
      items: pricedItems,
      status: 'Received', 
      isPaid: false,
      ...orderTotals(pricedItems),
      paymentMethod: total > 0 ? (paymentMethod === 'venmo' ? 'venmo' : 'cash') : 'none',
      ...(promoApplied && { promoCode }),
      notifySms: !!(notifySms && customerUid),
      createdAt: Date.now(), // Use timestamp for sorting
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    }

    if (!isStoreOpen.value) {
      alert("Sorry, the store just closed! We can't take new orders right now.");
      return;
    }

    await updateDrinkCount(customerUid, items.length);
    
    // Add to Firestore
    const docRef = await addDoc(collection(db, "orders"), newOrder);
    return docRef.id 
  }

  const updateDrinkCount = async (customerUid, numDrinks) => {
    if (!customerUid) {
      return;
    }

    try {
      const customerRef = doc(db, 'users', customerUid);
      
      await updateDoc(customerRef, {
        // This is atomic - Firebase handles the math on the server
        drinkCount: increment(numDrinks) 
      });
      
    } catch (error) {
      console.error("Error updating order/loyalty:", error);
    }
  };

  const updateStatus = async (orderId, newStatus) => {
    const orderRef = doc(db, "orders", orderId);

    await updateDoc(orderRef, { status: newStatus });

    // Let the customer know however they asked (notification and/or text); the
    // server decides and sends each at most once per order
    if (newStatus === 'Ready') {
      callApi('notify-ready', { orderId })
        .then(({ sent, pushed, reason }) => {
          const toast = useToastStore()
          if (reason === 'sms-failed') toast.error("Couldn't text the customer", 'The text message failed to send.')
          const how = [sent && 'texted', pushed && 'sent a notification to'].filter(Boolean)
          if (how.length) toast.success(`${how.join(' and ').replace(/^./, (c) => c.toUpperCase())} the customer.`)
        })
        .catch(err => useToastStore().error("Couldn't notify the customer", err.message))
    }
  }

  // Staff mark one drink free, or charge for it again
  const setDrinkFree = async (order, index, free) => {
    await updateDoc(doc(db, 'orders', order.id), setItemFree(order, index, free))
  }

  const setPaymentMethod = async (order, method) => {
    await updateDoc(doc(db, 'orders', order.id), { paymentMethod: method })
  }

  const togglePayment = async (orderId) => {
    // Find the order in our local reactive array first
    const order = orders.value.find(o => o.id === orderId);
    if (!order) return;
  
    const orderRef = doc(db, "orders", orderId);
    // Toggle the value based on what we have locally
    await updateDoc(orderRef, { isPaid: !order.isPaid });
  }

  // 4. Getters (Logic remains mostly the same, just handling data from DB)
  
  // KDS View: Oldest First
  const activeOrders = computed(() => {
    return orders.value
      .filter(o => o.status !== 'Completed')
      .sort((a,b) => a.createdAt - b.createdAt)
  })

  return { myOrders, listenToMyOrders, trackedOrder, trackOrder, menu, allDrinks, menuLoaded, modifierGroups, setModifierGroups, groupByKey, isOrderable, unorderableCartItems, addDrink, updateDrink, deleteDrink, seedDefaultMenu, orders, activeOrders, cart, isStoreOpen, features, venmoHandle, openedAt, listenToOrders, placeOrder, updateStatus, togglePayment, setDrinkFree, setPaymentMethod, addToCart, removeFromCart, clearCart }
})