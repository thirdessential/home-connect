// The Expo push token registered with the backend for the signed-in user (in
// memory only). Kept here, not in the push hook, so the auth store can read it
// at logout without importing the hook (which pulls in navigation + native modules).
let registered: string | undefined;

export const setRegisteredPushToken = (token: string | undefined) => {
  registered = token;
};
export const getRegisteredPushToken = () => registered;
