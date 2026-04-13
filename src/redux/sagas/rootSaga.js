import * as ACTION from '@/constants/constants';
import { takeLatest, all } from 'redux-saga/effects';
import authSaga from './authSaga';
import productSaga from './productSaga';
import profileSaga from './profileSaga';

function* rootSaga() {
  // Auth related watchers
  yield all([
    takeLatest(ACTION.SIGNIN, authSaga),
    takeLatest(ACTION.SIGNUP, authSaga),
    takeLatest(ACTION.SIGNOUT, authSaga),
    takeLatest(ACTION.SIGNIN_WITH_GOOGLE, authSaga),
    takeLatest(ACTION.SIGNIN_WITH_FACEBOOK, authSaga),
    takeLatest(ACTION.SIGNIN_WITH_GITHUB, authSaga),
    takeLatest(ACTION.ON_AUTHSTATE_CHANGED, authSaga),
    takeLatest(ACTION.ON_AUTHSTATE_SUCCESS, authSaga),
    takeLatest(ACTION.ON_AUTHSTATE_FAIL, authSaga),
    takeLatest(ACTION.SET_AUTH_PERSISTENCE, authSaga),
    takeLatest(ACTION.RESET_PASSWORD, authSaga)
  ]);

  // Product related watchers
  yield all([
    takeLatest(ACTION.ADD_PRODUCT, productSaga),
    takeLatest(ACTION.SEARCH_PRODUCT, productSaga),
    takeLatest(ACTION.REMOVE_PRODUCT, productSaga),
    takeLatest(ACTION.EDIT_PRODUCT, productSaga),
    takeLatest(ACTION.GET_PRODUCTS, productSaga)
  ]);

  // Profile related watchers
  yield all([
    takeLatest(ACTION.UPDATE_EMAIL, profileSaga),
    takeLatest(ACTION.UPDATE_PROFILE, profileSaga)
  ]);
}

export default rootSaga;
