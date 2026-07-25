// ==========================================================
// EDIT ME: paste in your own Firebase project's config here.
//
// Where to get this:
// 1. Go to https://console.firebase.google.com and create a free project.
// 2. In the project, click the "</>" (web app) icon to register a web app.
// 3. Firebase will show you an object exactly like the one below —
//    copy your real values in below (these are safe to be public;
//    the actual security comes from firestore.rules, not from hiding this).
// 4. Enable "Email/Password" under Build > Authentication > Sign-in method.
// 5. Create a Firestore database under Build > Firestore Database
//    (start in "production mode", then paste in firestore.rules — see README).
// ==========================================================

const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};

firebase.initializeApp(firebaseConfig);
