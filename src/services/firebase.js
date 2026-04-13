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

  // Validate IDs to prevent misuse of doc() with crafted values
  _validateId = (id) => {
    if (typeof id !== "string" || !/^[a-zA-Z0-9_-]+$/.test(id)) {
      throw new Error("Invalid id parameter");
    }
  };

  // Basic check for plain objects
  _isPlainObject = (v) =>
    v &&
    typeof v === "object" &&
    v.constructor === Object &&
    Object.prototype.toString.call(v) === "[object Object]";

  // Whitelist fields from user-supplied objects to avoid unintended writes
  _sanitizeObject = (obj, allowed = []) => {
    if (!this._isPlainObject(obj)) return {};
    const out = {};
    allowed.forEach((k) => {
      if (Object.prototype.hasOwnProperty.call(obj, k)) {
        out[k] = obj[k];
      }
    });
    return out;
  };

  // Sanitize basket/items arrays: limit length, validate ids, and normalize qty
  _sanitizeItemsArray = (items) => {
    if (!Array.isArray(items)) return [];
    const MAX_ITEMS = 100;
    const safe = [];
    for (let i = 0; i < Math.min(items.length, MAX_ITEMS); i += 1) {
      const it = items[i];
      if (!this._isPlainObject(it)) continue;
      const id = typeof it.id === "string" ? it.id : null;
      const qty =
        Number.isInteger(it.qty) || (typeof it.qty === "string" && /^\d+$/.test(it.qty))
          ? parseInt(it.qty, 10)
          : null;
      if (id && /^[a-zA-Z0-9_-]+$/.test(id) && qty && qty > 0) {
        safe.push({ id, qty });
      }
    }
    return safe;
  };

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
    this._validateId(id);
    const safeUser = this._sanitizeObject(user, [
      "fullname",
      "email",
      "address",
      "mobile",
      "avatar",
      "banner",
      "basket"
    ]);
    // Use merge to avoid accidentally wiping other fields
    return this.db.collection("users").doc(id).set(safeUser, { merge: true });
  };

  getUser = (id) => {
    this._validateId(id);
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
    this._validateId(id);
    const safeUpdates = this._sanitizeObject(updates, [
      "fullname",
      "email",
      "address",
      "mobile",
      "avatar",
      "banner"
    ]);
    if (Object.keys(safeUpdates).length === 0) {
      // Nothing safe to update
      return Promise.reject(new Error("No valid profile fields to update"));
    }
    return this.db.collection("users").doc(id).update(safeUpdates);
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
    this._validateId(userId);
    const safeItems = this._sanitizeItemsArray(items);
    return this.db.collection("users").doc(userId).update({ basket: safeItems });
  };

  setAuthPersistence = () =>
    this.auth.setPersistence(app.auth.Auth.Persistence.LOCAL);

  // // PRODUCT ACTIONS --------------

  getSingleProduct = (id) => {
    this._validateId(id);
    return this.db.collection("products").doc(id).get();
  };

  getProducts = (lastRefKey) => {
    let didTimeout = false;

    return new Promise((resolve, reject) => {
      (async () => {
        if (lastRefKey) {
          try {
            if (typeof lastRefKey === "string") this._validateId(lastRefKey);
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
            // Avoid fetching the entire collection (can be expensive/abusive).
            // If a total count is needed, use a dedicated counter or Firestore count() aggregation.
            let total = null;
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
          const safeSearchKey = typeof searchKey === "string" ? searchKey.trim() : "";
          if (!safeSearchKey) {
            clearTimeout(timeout);
            resolve({ products: [], lastKey: null });
            return;
          }
          // limit and sanitize tokens to prevent abuse of array-contains-any
          const tokens = safeSearchKey
            .split(/\s+/)
            .map((t) => t.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 30))
            .filter(Boolean)
            .slice(0, 10);
          const searchedNameRef = productsRef
            .orderBy("name_lower")
            .where("name_lower", ">=", safeSearchKey)
            .where("name_lower", "<=", `${safeSearchKey}\uf8ff`)
            .limit(12);
          const searchedKeywordsRef = productsRef
            .orderBy("dateAdded", "desc")
            .where("keywords", "array-contains-any", tokens)
            .limit(12);

          // const totalResult = await totalQueryRef.get();
          const nameSnaps = await searchedNameRef.get();
          const keywordsSnaps = await searchedKeywordsRef.get();
          // const total = totalResult.docs.length;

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
    this._validateId(id);
    const safeProduct = this._sanitizeObject(product, [
      "name",
      "name_lower",
      "description",
      "price",
      "keywords",
      "isFeatured",
      "isRecommended",
      "dateAdded",
      "images"
    ]);
    return this.db.collection("products").doc(id).set(safeProduct, { merge: true });
  };

  generateKey = () => this.db.collection("products").doc().id;

  storeImage = async (id, folder, imageFile) => {
    const snapshot = await this.storage.ref(folder).child(id).put(imageFile);
    const downloadURL = await snapshot.ref.getDownloadURL();

    return downloadURL;
  };

  deleteImage = (id) => this.storage.ref("products").child(id).delete();

  editProduct = (id, updates) => {
    this._validateId(id);
    const safeUpdates = this._sanitizeObject(updates, [
      "name",
      "name_lower",
      "description",
      "price",
      "keywords",
      "isFeatured",
      "isRecommended",
      "images"
    ]);
    if (Object.keys(safeUpdates).length === 0) {
      return Promise.reject(new Error("No valid product fields to update"));
    }
    return this.db.collection("products").doc(id).update(safeUpdates);
  };

  removeProduct = (id) => {
    this._validateId(id);
    return this.db.collection("products").doc(id).delete();
  };
}

const firebaseInstance = new Firebase();

export default firebaseInstance;
