import app from "firebase/app";
import "firebase/auth";
import "firebase/firestore";
import "firebase/storage";
import firebaseConfig from "./config";

class Firebase {
  constructor() {
    app.initializeApp(firebaseConfig);

    this.storage = app.storage();
    this.db = app.firestore();
    this.auth = app.auth();
  }

  // Helper validators to avoid unsafe user-controlled input in Firestore queries
  isValidId = (id) =>
    typeof id === 'string' && id.length > 0 && /^[A-Za-z0-9-_]+$/.test(id);

  sanitizeSearchKey = (key) =>
    (typeof key === 'string' ? key.trim().toLowerCase().slice(0, 100) : '');

  isValidFolder = (folder) =>
    typeof folder === 'string' &&
    folder.length > 0 &&
    /^[A-Za-z0-9/_-]+$/.test(folder) &&
    !folder.includes('..');

  // AUTH ACTIONS ------------

  createAccount = (email, password) =>
    this.auth.createUserWithEmailAndPassword(email, password);

  signIn = (email, password) =>
    this.auth.signInWithEmailAndPassword(email, password);

  signInWithGoogle = () =>
    this.auth.signInWithPopup(new app.auth.GoogleAuthProvider());

  signInWithFacebook = () =>
    this.auth.signInWithPopup(new app.auth.FacebookAuthProvider());

  signInWithGithub = () =>
    this.auth.signInWithPopup(new app.auth.GithubAuthProvider());

  signOut = () => this.auth.signOut();

  passwordReset = (email) => this.auth.sendPasswordResetEmail(email);

  addUser = (id, user) => {
    if (!this.isValidId(id)) return Promise.reject(new Error("Invalid user id"));
    return this.db.collection("users").doc(id).set(user);
  };

  getUser = (id) => {
    if (!this.isValidId(id)) return Promise.reject(new Error("Invalid user id"));
    return this.db.collection("users").doc(id).get();
  };

  passwordUpdate = (password) => this.auth.currentUser.updatePassword(password);

  changePassword = (currentPassword, newPassword) =>
    new Promise((resolve, reject) => {
      this.reauthenticate(currentPassword)
        .then(() => {
          const user = this.auth.currentUser;
          user
            .updatePassword(newPassword)
            .then(() => {
              resolve("Password updated successfully!");
            })
            .catch((error) => reject(error));
        })
        .catch((error) => reject(error));
    });

  reauthenticate = (currentPassword) => {
    const user = this.auth.currentUser;
    const cred = app.auth.EmailAuthProvider.credential(
      user.email,
      currentPassword
    );

    return user.reauthenticateWithCredential(cred);
  };

  updateEmail = (currentPassword, newEmail) =>
    new Promise((resolve, reject) => {
      this.reauthenticate(currentPassword)
        .then(() => {
          const user = this.auth.currentUser;
          user
            .updateEmail(newEmail)
            .then(() => {
              resolve("Email Successfully updated");
            })
            .catch((error) => reject(error));
        })
        .catch((error) => reject(error));
    });

  updateProfile = (id, updates) => {
    if (!this.isValidId(id)) return Promise.reject(new Error("Invalid user id"));
    return this.db.collection("users").doc(id).update(updates);
  };

  onAuthStateChanged = () =>
    new Promise((resolve, reject) => {
      this.auth.onAuthStateChanged((user) => {
        if (user) {
          resolve(user);
        } else {
          reject(new Error("Auth State Changed failed"));
        }
      });
    });

  saveBasketItems = (items, userId) => {
    if (!this.isValidId(userId)) return Promise.reject(new Error("Invalid user id"));
    if (!Array.isArray(items)) return Promise.reject(new Error("Invalid basket items"));
    return this.db.collection("users").doc(userId).update({ basket: items });
  };

  setAuthPersistence = () =>
    this.auth.setPersistence(app.auth.Auth.Persistence.LOCAL);

  // // PRODUCT ACTIONS --------------

  getSingleProduct = (id) => {
    if (!this.isValidId(id)) return Promise.reject(new Error("Invalid product id"));
    return this.db.collection("products").doc(id).get();
  };

  getProducts = (lastRefKey) => {
    let didTimeout = false;

    return new Promise((resolve, reject) => {
      (async () => {
        if (lastRefKey) {
          // validate pagination token is a document-like object
          if (typeof lastRefKey !== "object" || !lastRefKey.id) {
            reject(new Error("Invalid pagination reference"));
            return;
          }
          try {
            const query = this.db
              .collection("products")
              .orderBy(app.firestore.FieldPath.documentId())
              .startAfter(lastRefKey)
              .limit(12);

            const snapshot = await query.get();
            const products = [];
            snapshot.forEach((doc) =>
              products.push({ id: doc.id, ...doc.data() })
            );
            const lastKey = snapshot.docs[snapshot.docs.length - 1];

            resolve({ products, lastKey });
          } catch (e) {
            reject(e?.message || ":( Failed to fetch products.");
          }
        } else {
          const timeout = setTimeout(() => {
            didTimeout = true;
            reject(new Error("Request timeout, please try again"));
          }, 15000);

          try {
            const totalQuery = await this.db.collection("products").get();
            const total = totalQuery.docs.length;
            const query = this.db
              .collection("products")
              .orderBy(app.firestore.FieldPath.documentId())
              .limit(12);
            const snapshot = await query.get();

            clearTimeout(timeout);
            if (!didTimeout) {
              const products = [];
              snapshot.forEach((doc) =>
                products.push({ id: doc.id, ...doc.data() })
              );
              const lastKey = snapshot.docs[snapshot.docs.length - 1];

              resolve({ products, lastKey, total });
            }
          } catch (e) {
            if (didTimeout) return;
            reject(e?.message || ":( Failed to fetch products.");
          }
        }
      })();
    });
  };

  searchProducts = (searchKey) => {
    let didTimeout = false;

    return new Promise((resolve, reject) => {
      (async () => {
        const productsRef = this.db.collection("products");

        const timeout = setTimeout(() => {
          didTimeout = true;
          reject(new Error("Request timeout, please try again"));
        }, 15000);

        try {
          const sanitizedKey = this.sanitizeSearchKey(searchKey);
          if (!sanitizedKey) {
            clearTimeout(timeout);
            resolve({ products: [], lastKey: null });
            return;
          }

          // limit keyword terms and remove empty strings
          const keywordsArray = sanitizedKey.split(/\s+/).filter(Boolean).slice(0, 10);

          const searchedNameRef = productsRef
            .orderBy("name_lower")
            .where("name_lower", ">=", sanitizedKey)
            .where("name_lower", "<=", `${sanitizedKey}\uf8ff`)
            .limit(12);
          const searchedKeywordsRef = productsRef
            .orderBy("dateAdded", "desc")
            .where("keywords", "array-contains-any", keywordsArray)
            .limit(12);

          const nameSnaps = await searchedNameRef.get();
          const keywordsSnaps = keywordsArray.length ? await searchedKeywordsRef.get() : { empty: true, forEach: () => {}, docs: [] };

          clearTimeout(timeout);
          if (!didTimeout) {
            const searchedNameProducts = [];
            const searchedKeywordsProducts = [];
            let lastKey = null;

            if (!nameSnaps.empty) {
              nameSnaps.forEach((doc) => {
                searchedNameProducts.push({ id: doc.id, ...doc.data() });
              });
              lastKey = nameSnaps.docs[nameSnaps.docs.length - 1];
            }

            if (!keywordsSnaps.empty) {
              keywordsSnaps.forEach((doc) => {
                searchedKeywordsProducts.push({ id: doc.id, ...doc.data() });
              });
            }

            // MERGE PRODUCTS
            const mergedProducts = [
              ...searchedNameProducts,
              ...searchedKeywordsProducts,
            ];
            const hash = {};

            mergedProducts.forEach((product) => {
              hash[product.id] = product;
            });

            resolve({ products: Object.values(hash), lastKey });
          }
        } catch (e) {
          if (didTimeout) return;
          reject(e);
        }
      })();
    });
  };

  getFeaturedProducts = (itemsCount = 12) =>
    this.db
      .collection("products")
      .where("isFeatured", "==", true)
      .limit(itemsCount)
      .get();

  getRecommendedProducts = (itemsCount = 12) =>
    this.db
      .collection("products")
      .where("isRecommended", "==", true)
      .limit(itemsCount)
      .get();

  addProduct = (id, product) => {
    if (!this.isValidId(id)) return Promise.reject(new Error("Invalid product id"));
    return this.db.collection("products").doc(id).set(product);
  };

  generateKey = () => this.db.collection("products").doc().id;

  storeImage = async (id, folder, imageFile) => {
    if (!this.isValidId(id)) return Promise.reject(new Error("Invalid image id"));
    if (!this.isValidFolder(folder)) return Promise.reject(new Error("Invalid folder"));
    const snapshot = await this.storage.ref(folder).child(id).put(imageFile);
    const downloadURL = await snapshot.ref.getDownloadURL();

    return downloadURL;
  };

  deleteImage = (id) => {
    if (!this.isValidId(id)) return Promise.reject(new Error("Invalid image id"));
    return this.storage.ref("products").child(id).delete();
  };

  editProduct = (id, updates) => {
    if (!this.isValidId(id)) return Promise.reject(new Error("Invalid product id"));
    return this.db.collection("products").doc(id).update(updates);
  };

  removeProduct = (id) => {
    if (!this.isValidId(id)) return Promise.reject(new Error("Invalid product id"));
    return this.db.collection("products").doc(id).delete();
  };
}

const firebaseInstance = new Firebase();

export default firebaseInstance;
