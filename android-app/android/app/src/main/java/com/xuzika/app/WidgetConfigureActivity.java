package com.xuzika.app;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.ArrayAdapter;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;

/** 添加桌面小组件时选一位联系人；绑定只写 widgetId，不切换当前聊天。 */
public class WidgetConfigureActivity extends Activity {

    private int widgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private final ArrayList<String> cids = new ArrayList<>();
    private final ArrayList<String> names = new ArrayList<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        widgetId = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        setResult(RESULT_CANCELED);
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) { finish(); return; }

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        int pad = Math.round(getResources().getDisplayMetrics().density * 18);
        root.setPadding(pad, pad, pad, 0);
        TextView title = new TextView(this);
        title.setText("小组件固定给谁");
        title.setTextSize(18);
        title.setGravity(Gravity.CENTER);
        root.addView(title);
        TextView tip = new TextView(this);
        tip.setText("选一位联系人；之后切聊天不会把小组件带走。");
        tip.setTextSize(13);
        tip.setPadding(0, pad / 2, 0, pad);
        root.addView(tip);

        try {
            JSONArray arr = new JSONArray(XzWidgetProvider.contactIndex(this));
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                String cid = o.optString("cid", "");
                if (cid.isEmpty()) continue;
                cids.add(cid);
                names.add(o.optString("name", "联系人"));
            }
        } catch (Exception ignored) {}
        if (cids.isEmpty()) {
            tip.setText("还没有联系人。先打开序字卡同步一下，再回来添加小组件。");
            setContentView(root);
            return;
        }

        ListView list = new ListView(this);
        list.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_list_item_1, names));
        list.setOnItemClickListener((parent, view, position, id) -> {
            XzWidgetProvider.bind(this, widgetId, cids.get(position));
            Intent data = new Intent();
            data.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
            setResult(RESULT_OK, data);
            finish();
        });
        root.addView(list, new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT, 1f));
        setContentView(root);
    }
}
