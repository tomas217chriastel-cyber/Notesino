package com.notesino.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Wakes up for a scheduled reminder (or after a reboot, to set them again). */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || "android.intent.action.MY_PACKAGE_REPLACED".equals(action)) {
            Reminders.restore(context);
            return;
        }
        Reminders.show(context, intent.getStringExtra(Reminders.EXTRA_TITLE), intent.getStringExtra(Reminders.EXTRA_BODY), intent.getStringExtra(Reminders.EXTRA_TAG));
    }
}
