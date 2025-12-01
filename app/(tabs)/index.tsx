import { getFCMToken } from "@/utils/pushToken";
import * as Notifications from "expo-notifications";
import React, { useEffect, useState } from "react";
import {
  Alert,
  AppState,
  Button,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

export default function IndexScreen() {
  const [pushToken, setPushToken] = useState("");
  const [hour, setHour] = useState("");
  const [minute, setMinute] = useState("");
  const [ampm, setAmpm] = useState("AM");
  const [scheduledTime, setScheduledTime] = useState("");

  useEffect(() => {
    setupNotifications();

    const subscription = Notifications.addNotificationReceivedListener(
      (notification) => {
        console.log("✅ NOTIFICATION RECEIVED:", notification);
      }
    );

    const responseSubscription = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        console.log("✅ NOTIFICATION TAPPED:", response);
      }
    );

    // Reschedule when app comes to foreground
    const appStateSubscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active' && scheduledTime) {
        console.log('App active, checking if reschedule needed');
        checkAndReschedule();
      }
    });

    return () => {
      subscription.remove();
      responseSubscription.remove();
      appStateSubscription.remove();
    };
  }, [scheduledTime]);

  async function setupNotifications() {
    try {
      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;

      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }

      if (finalStatus !== 'granted') {
        Alert.alert('Permission Required', 'Please enable notifications in settings');
        return;
      }

      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('daily-reminders', {
          name: 'Daily Reminders',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          sound: 'default',
          enableVibrate: true,
          showBadge: true,
          lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
        });
        console.log('✅ Android notification channel created');
      }
    } catch (error) {
      console.error('❌ Error setting up notifications:', error);
    }
  }

  async function handleGetToken() {
    const token = await getFCMToken();
    if (token) {
      setPushToken(token);
      Alert.alert("Push Token", token);
    }
  }

  async function testImmediateNotification() {
    try {
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: "Test Notification 🔔",
          body: "This is a test notification",
          sound: true,
          priority: Notifications.AndroidNotificationPriority.HIGH,
          ...(Platform.OS === 'android' && {
            channelId: 'daily-reminders',
          }),
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: 2,
        },
      });
      console.log("✅ Test notification scheduled with ID:", id);
      Alert.alert("Test Scheduled", "You should receive a notification in 2 seconds");
    } catch (error) {
      console.error("❌ Error scheduling test notification:", error);
      Alert.alert("Error", `Failed to schedule test: ${(error as Error).message}`);
    }
  }

  function getNextDailyTime(targetHour: number, targetMinute: number): Date {
    const now = new Date();
    const next = new Date();
    next.setHours(targetHour, targetMinute, 0, 0);

    // If time has passed today, schedule for tomorrow
    if (next <= now) {
      next.setDate(next.getDate() + 1);
    }

    return next;
  }

  async function scheduleSingleNotification(targetHour: number, targetMinute: number, timeString: string) {
    console.log(`📅 Scheduling daily notification for ${targetHour}:${targetMinute}`);

    const trigger: Notifications.CalendarTriggerInput = {
      type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
      hour: targetHour,
      minute: targetMinute,
      repeats: true,
    };

    console.log(`📅 Scheduling daily notification for ${targetHour}:${targetMinute} with trigger:`, JSON.stringify(trigger));

    const notificationId = await Notifications.scheduleNotificationAsync({
      content: {
        title: "Daily Reminder ⏰",
        body: `Your daily notification at ${timeString}`,
        sound: true,
        priority: Notifications.AndroidNotificationPriority.HIGH,
        data: {
          type: "daily_reminder",
          scheduledTime: timeString,
          targetHour,
          targetMinute,
        },
        ...(Platform.OS === 'android' && {
          channelId: 'daily-reminders',
        }),
      },
      trigger,
    });

    return { notificationId };
  }

  async function scheduleDailyNotification() {
    try {
      const h = parseInt(hour);
      const m = parseInt(minute);

      if (isNaN(h) || isNaN(m) || h < 1 || h > 12 || m < 0 || m > 59) {
        Alert.alert("Invalid time", "Enter a valid time like 07 : 30 PM");
        return;
      }

      // Convert to 24-hour format
      let finalHour;
      if (ampm === "PM") {
        finalHour = h === 12 ? 12 : h + 12;
      } else {
        finalHour = h === 12 ? 0 : h;
      }

      const timeString = `${hour}:${minute.padStart(2, '0')} ${ampm}`;

      console.log(`🔔 Setting up daily notification for ${timeString} (${finalHour}:${m})`);

      // Cancel all existing notifications
      await Notifications.cancelAllScheduledNotificationsAsync();

      // Schedule the first notification
      const { notificationId } = await scheduleSingleNotification(
        finalHour,
        m,
        timeString
      );

      const nextTime = getNextDailyTime(finalHour, m);

      // Store the scheduled time for rescheduling
      setScheduledTime(JSON.stringify({ hour: finalHour, minute: m, timeString }));

      console.log("✅ Notification scheduled with ID:", notificationId);

      // Verify
      const scheduled = await Notifications.getAllScheduledNotificationsAsync();
      console.log(`📋 Total scheduled notifications: ${scheduled.length}`);

      Alert.alert(
        "✅ Scheduled Successfully!",
        `Daily notification set for ${timeString}\n\n` +
        `Next notification:\n${nextTime.toLocaleString()}\n\n` +
        `⚠️ Important:\n` +
        `• Keep app installed (don't force close)\n` +
        `• Disable battery optimization\n` +
        `• The app will auto-reschedule daily`
      );
    } catch (error) {
      console.error("❌ Error scheduling notification:", error);
      Alert.alert("Error", `Failed to schedule:\n${(error as Error).message}`);
    }
  }

  async function checkAndReschedule() {
    if (!scheduledTime) return;

    try {
      const { hour: targetHour, minute: targetMinute, timeString } = JSON.parse(scheduledTime);
      const scheduled = await Notifications.getAllScheduledNotificationsAsync();

      // If no notifications scheduled, reschedule it
      if (scheduled.length === 0) {
        console.log('⚠️ No notifications found, rescheduling...');
        const { notificationId } = await scheduleSingleNotification(
          targetHour,
          targetMinute,
          timeString
        );
        console.log('✅ Rescheduled with ID:', notificationId);
      }
    } catch (error) {
      console.error('❌ Error in checkAndReschedule:', error);
    }
  }

  async function checkScheduledNotifications() {
    try {
      const scheduled = await Notifications.getAllScheduledNotificationsAsync();
      console.log("📋 All scheduled notifications:", JSON.stringify(scheduled, null, 2));

      if (scheduled.length === 0) {
        Alert.alert(
          "No Scheduled Notifications",
          "You don't have any scheduled notifications.\n\n" +
          "Try the 'Test Immediate Notification' first."
        );
      } else {
        const details = scheduled
          .map((n, i) => {
            const trigger = n.trigger as any;
            let triggerInfo = "";

            if (trigger.type === "timeInterval") {
              const triggerDate = new Date(Date.now() + (trigger.seconds * 1000));
              triggerInfo = `⏰ ${triggerDate.toLocaleString()}\n   (in ${Math.floor(trigger.seconds / 60)} minutes)`;
            } else if (trigger.type === "date") {
              const date = new Date(trigger.value);
              triggerInfo = `⏰ ${date.toLocaleString()}`;
            } else if (trigger.type === "calendar") {
              triggerInfo = `⏰ ${String(trigger.hour).padStart(2, '0')}:${String(trigger.minute).padStart(2, '0')}`;
            }

            return `${i + 1}. ${n.content.title}\n${triggerInfo}`;
          })
          .join("\n\n");

        Alert.alert(
          "Scheduled Notifications",
          `Found ${scheduled.length} notification(s):\n\n${details}`
        );
      }
    } catch (error) {
      console.error("❌ Error checking notifications:", error);
      Alert.alert("Error", `Failed to check: ${(error as Error).message}`);
    }
  }

  async function cancelAllNotifications() {
    try {
      await Notifications.cancelAllScheduledNotificationsAsync();
      setScheduledTime("");
      console.log("✅ All notifications cancelled");
      Alert.alert("Cancelled", "All scheduled notifications have been cancelled");
    } catch (error) {
      console.error("❌ Error cancelling:", error);
      Alert.alert("Error", `Failed to cancel: ${(error as Error).message}`);
    }
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Daily Notification Scheduler</Text>
      <Text style={styles.subtitle}>Managed Expo - No Prebuild</Text>

      <Button title="Get Firebase Push Token" onPress={handleGetToken} />

      <View style={{ height: 24 }} />

      <Text style={{ fontSize: 18, fontWeight: "600", marginBottom: 10 }}>
        Set Daily Notification Time
      </Text>

      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          placeholder="HH"
          keyboardType="numeric"
          maxLength={2}
          value={hour}
          onChangeText={setHour}
        />

        <Text style={{ fontSize: 22 }}>:</Text>

        <TextInput
          style={styles.input}
          placeholder="MM"
          keyboardType="numeric"
          maxLength={2}
          value={minute}
          onChangeText={setMinute}
        />

        <TextInput
          style={[styles.input, { width: 60 }]}
          placeholder="AM/PM"
          value={ampm}
          onChangeText={(val) => setAmpm(val.toUpperCase())}
          maxLength={2}
        />
      </View>

      <View style={{ height: 16 }} />

      <Button
        title="Schedule Daily Notification"
        onPress={scheduleDailyNotification}
        color="#007AFF"
      />

      <View style={{ height: 12 }} />

      <Button
        title="Test Immediate Notification (2s)"
        onPress={testImmediateNotification}
        color="#34C759"
      />

      <View style={{ height: 12 }} />

      <Button
        title="Check Scheduled Notifications"
        onPress={checkScheduledNotifications}
        color="#5856D6"
      />

      <View style={{ height: 12 }} />

      <Button
        title="Cancel All Notifications"
        onPress={cancelAllNotifications}
        color="#FF3B30"
      />

      {scheduledTime && (
        <Text style={styles.info}>
          ✅ Auto-reschedule enabled
        </Text>
      )}

      {pushToken ? (
        <Text selectable style={styles.token}>
          Token: {pushToken}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
    backgroundColor: '#f5f5f5',
  },
  title: {
    fontSize: 22,
    marginBottom: 4,
    fontWeight: "600",
  },
  subtitle: {
    fontSize: 14,
    marginBottom: 20,
    color: '#666',
  },
  info: {
    marginTop: 16,
    fontSize: 14,
    color: '#34C759',
    fontWeight: '600',
  },
  token: {
    marginTop: 20,
    fontSize: 10,
    color: "#555",
    padding: 10,
    backgroundColor: '#fff',
    borderRadius: 8,
  },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    backgroundColor: '#fff',
    padding: 8,
    width: 60,
    textAlign: "center",
    borderRadius: 6,
    fontSize: 18,
  },
});