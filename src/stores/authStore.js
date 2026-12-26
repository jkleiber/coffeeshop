import { defineStore } from 'pinia'
import { ref } from 'vue'
import { auth, db } from '../firebase'
import {
  signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword,
  signInWithCustomToken, linkWithCredential, EmailAuthProvider,
  sendPasswordResetEmail, verifyPasswordResetCode, confirmPasswordReset,
} from 'firebase/auth'
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore'
import router from '@/router'
import { callApi } from '@/api'
import { useToastStore } from './toastStore'

export const useAuthStore = defineStore('auth', () => {
  const user = ref(null)
  const userName = ref(null)
  const drinkCount = ref(0)
  const isEmployee = ref(false)
  const isAdmin = ref(false)
  const isLoggedIn = ref(false)
  // Phone-only guests: signed in by a texted code, no email or password yet
  const isGuest = ref(false)
  const phoneNumber = ref(null)
  const loading = ref(true)
  const authInitialized = ref(null)
    const initPromise = new Promise(resolve => {
    authInitialized.value = resolve
  })

  const updateCurrentUser = (userDoc) => {
    // A signed-in Firebase user whose profile doc doesn't exist yet (mid-registration)
    // counts as signed out until the doc is written
    const data = userDoc?.exists() ? userDoc.data() : null
    if (data) {
      // Admins can do everything employees can, plus manage the menu
      isAdmin.value = data.role === 'admin'
      isEmployee.value = data.role === 'employee' || data.role === 'admin'
      isLoggedIn.value = true
      isGuest.value = data.guest === true
      phoneNumber.value = data.phoneNumber ?? null
      userName.value = data.name ?? ''
      drinkCount.value = data.drinkCount ?? 0
    } else {
      if (!userDoc) user.value = null
      userName.value = ""
      drinkCount.value = 0
      isEmployee.value = false
      isAdmin.value = false
      isLoggedIn.value = false
      isGuest.value = false
      phoneNumber.value = null
    }
  }

  const reloadProfile = async () => {
    if (!auth.currentUser) return updateCurrentUser(null)
    user.value = auth.currentUser
    updateCurrentUser(await getDoc(doc(db, 'users', auth.currentUser.uid)))
  }

  // Initialize and listen for auth changes
  onAuthStateChanged(auth, async (firebaseUser) => {
    loading.value = true
    if (firebaseUser) {
      user.value = firebaseUser
      // Check Firestore for employee status
      const userDoc = await getDoc(doc(db, "users", firebaseUser.uid))
      updateCurrentUser(userDoc);
    } else {
      updateCurrentUser(null);
    }
    loading.value = false
    authInitialized.value()
  })

  const register = async (email, password, name) => {
    // A phone guest keeps the same Firebase user: adding an email and password
    // to it keeps their order history and punch card
    if (isGuest.value && auth.currentUser) {
      try {
        await linkWithCredential(auth.currentUser, EmailAuthProvider.credential(email, password))
        await updateDoc(doc(db, 'users', auth.currentUser.uid), { name, email, guest: false })
        await reloadProfile()
        router.push('/profile')
        return
      } catch (err) {
        throw new Error(err.message)
      }
    }
    try {
      // 1. Create the user in Firebase Auth
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const uid = userCredential.user.uid;
  
      // 2. Create the user document in Firestore
      await setDoc(doc(db, 'users', uid), {
        name: name,
        email: email,
        role: 'customer', // Default role
        createdAt: new Date(),
        drinkCount: 0
      });
  
      // 3. Update local state, count the order they just placed, and redirect
      await reloadProfile();
      await claimDeviceOrder();

      await router.push(nextRoute());
    } catch (err) {
      throw new Error(err.message);
    }
  };

  // The guest order this device is waiting on counts toward the account that
  // signs in or registers here (see api/account/claim-order.js). Best effort:
  // signing in still works if it can't be added.
  // Where to go after signing in: ?redirect=/somewhere (same-site paths only),
  // e.g. back to the order tracker from its rewards card; else the profile.
  const nextRoute = () => {
    const r = router.currentRoute.value.query.redirect
    return typeof r === 'string' && /^\/(?![\/\\])/.test(r) ? r : '/profile'
  }

  const claimDeviceOrder = async () => {
    const orderId = localStorage.getItem('activeOrderId')
    if (!orderId) return
    try {
      const { claimed, drinks, reason } = await callApi('account/claim-order', { orderId })
      if (claimed) {
        await reloadProfile()
        useToastStore().success(`Your order counted: ${drinks} drink${drinks === 1 ? '' : 's'} added to your punch card.`)
      } else if (reason === 'staff') {
        useToastStore().show("Staff accounts don't earn rewards, so this order wasn't added.")
      }
    } catch (err) {
      if (['order-taken', 'order-too-old', 'not-found'].includes(err.code)) return
      console.warn('Could not add your order:', err)
      useToastStore().error("We couldn't add your order to your punch card.", err.message)
    }
  }

  const login = async (email, password) => {
    try {
        const userCredential = await signInWithEmailAndPassword(auth, email, password)
        
        // 1. Check firestore for employee status to keep state fresh.
        const userDoc = await getDoc(doc(db, "users", userCredential.user.uid))
        updateCurrentUser(userDoc)
        await claimDeviceOrder()
    
        // 2. NOW push the route. Doing it here ensures the state is ready.
        await router.push(nextRoute())
        
      } catch (err) {
        throw err
      }
  }

  const logout = async () => {
    try {
        await signOut(auth)
        updateCurrentUser(null)

        await router.push('/')
    } catch (error) {
        console.error("Logout failed")
        console.error(error)
    }
  }

  // Deletes the signed-in customer's account on the server, then signs out here
  const deleteAccount = async () => {
    const result = await callApi('account/delete')
    localStorage.removeItem('activeOrderId')
    localStorage.removeItem('dismissedOrderId')
    await logout()
    return result
  }

  // Texts a verification code; returns the number in +1... form
  const sendPhoneCode = async (phone) => (await callApi('phone/start', { phone })).phone

  // Signs in with a texted code, as a phone guest unless the number is on an account.
  // A new number needs a name (the server answers code 'name-required').
  // Password reset. The email links back to /reset-password when the Firebase
  // console's action URL points there; otherwise Firebase's own page handles it
  // and its continue button returns to /login.
  const requestPasswordReset = async (email) => {
    const continueUrl = { url: `${window.location.origin}/login` }
    try {
      await sendPasswordResetEmail(auth, email, continueUrl)
    } catch (err) {
      // A site address not in Firebase's authorized domains can't be the
      // continue link. Send the email without one rather than failing.
      if (err.code === 'auth/unauthorized-continue-uri' || err.code === 'auth/invalid-continue-uri') {
        await sendPasswordResetEmail(auth, email)
      } else if (err.code !== 'auth/user-not-found') {
        // Not saying whether an account exists keeps emails private
        throw err
      }
    }
  }

  // The email the reset link is for; throws if the link is expired or used
  const checkPasswordResetCode = (code) => verifyPasswordResetCode(auth, code)

  const resetPassword = async (code, newPassword) => {
    const email = await verifyPasswordResetCode(auth, code)
    await confirmPasswordReset(auth, code, newPassword)
    await login(email, newPassword)
  }

  const signInWithPhone = async (phone, code, name) => {
    const { customToken } = await callApi('phone/verify', { phone, code, name })
    await signInWithCustomToken(auth, customToken)
    await reloadProfile()
    await claimDeviceOrder()
  }

  // Adds a verified number to the signed-in account. Drinks ordered as a phone
  // guest with that number move into the account; returns what was merged.
  const linkPhone = async (phone, code) => {
    const result = await callApi('phone/verify', { phone, code, link: true })
    await auth.currentUser.getIdToken(true) // pick up the new phone_number claim
    await reloadProfile()
    return result
  }

  const refreshUserAfterOrder = async () => {
    // Guests have no user doc to refresh
    if (isLoggedIn.value && user.value) {
      const userDoc = await getDoc(doc(db, "users", user.value.uid))
      updateCurrentUser(userDoc)
    }
  }

  return { nextRoute, deleteAccount, requestPasswordReset, checkPasswordResetCode, resetPassword, user, userName, isEmployee, isAdmin, isGuest, phoneNumber, reloadProfile, sendPhoneCode, signInWithPhone, linkPhone, isLoggedIn, loading, drinkCount, register, login, logout, initPromise, refreshUserAfterOrder }
})