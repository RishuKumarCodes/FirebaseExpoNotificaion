import * as Device from "expo-device";
import * as Notifications from "expo-notifications";

export async function getFCMToken() {
  if (!Device.isDevice) {
    console.warn("FCM only works on real devices");
    alert("FCM only works on real devices");
    return null;
  }

  const { status } = await Notifications.requestPermissionsAsync();
  if (status !== "granted") {
    console.warn("Notification permission not granted");
    alert("Notification permission not granted");
    return null;
  }

  try {
    const fcmToken = await Notifications.getDevicePushTokenAsync();
    console.log("FCM Token:", fcmToken.data);
    return fcmToken.data;
  } catch (error) {
    console.error("Error getting FCM token:", error);
    alert(`Error getting FCM token: ${error.message}`);
    return null;
  }
}