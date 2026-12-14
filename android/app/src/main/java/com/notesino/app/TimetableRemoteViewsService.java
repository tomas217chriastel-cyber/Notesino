package com.notesino.app;

import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import java.util.List;

public class TimetableRemoteViewsService extends RemoteViewsService {

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new Factory(getApplicationContext());
    }

    private static class Factory implements RemoteViewsFactory {

        private final Context context;
        private List<TimetableStore.Period> periods;

        Factory(Context context) {
            this.context = context;
        }

        @Override
        public void onCreate() {
        }

        private int current = -1;

        @Override
        public void onDataSetChanged() {
            periods = TimetableStore.todaysPeriods(context);
            java.util.Calendar c = java.util.Calendar.getInstance();
            current = TimetableWidgetProvider.now(periods, c.get(java.util.Calendar.HOUR_OF_DAY) * 60 + c.get(java.util.Calendar.MINUTE)).current;
        }

        @Override
        public void onDestroy() {
        }

        @Override
        public int getCount() {
            return periods == null ? 0 : periods.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            RemoteViews row = new RemoteViews(context.getPackageName(), R.layout.widget_timetable_item);
            TimetableStore.Period p = periods.get(position);

            String timeLabel = p.end != null && p.end.length() > 0 ? p.start + "–" + p.end : p.start;
            row.setTextViewText(R.id.item_time, timeLabel);

            boolean sk = OrbitData.sk(context);
            row.setInt(R.id.widget_item_root, "setBackgroundResource", position == current ? R.drawable.widget_item_now : R.drawable.widget_item_background);
            if (p.free) {
                row.setTextViewText(R.id.item_subject, sk ? "Voľná hodina" : "Free period");
            } else {
                row.setTextViewText(R.id.item_subject, p.subject);
            }

            StringBuilder detail = new StringBuilder();
            if (p.room != null && p.room.trim().length() > 0) detail.append(p.room.trim());
            if (p.teacher != null && p.teacher.trim().length() > 0) {
                if (detail.length() > 0) detail.append(" · ");
                detail.append(p.teacher.trim());
            }
            row.setTextViewText(R.id.item_room, detail.toString());
            row.setViewVisibility(R.id.item_room, detail.length() > 0 ? View.VISIBLE : View.GONE);

            int color;
            try {
                color = p.color != null ? Color.parseColor(p.color) : context.getResources().getColor(R.color.calc_eq);
            } catch (IllegalArgumentException e) {
                color = context.getResources().getColor(R.color.calc_eq);
            }
            row.setInt(R.id.item_color, "setBackgroundColor", color);
            row.setOnClickFillInIntent(R.id.widget_item_root, new Intent());
            return row;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

        @Override
        public boolean hasStableIds() {
            return true;
        }
    }
}
