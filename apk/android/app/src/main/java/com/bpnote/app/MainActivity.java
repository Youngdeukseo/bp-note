package com.bpnote.app;

import android.os.Bundle;
import android.app.Activity;
import android.content.Intent;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.annotation.ActivityCallback;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintManager;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ReportPrintPlugin.class);
        super.onCreate(savedInstanceState);
        // Refresh web assets only; preserve cookies, localStorage and health records.
        getBridge().getWebView().getSettings().setCacheMode(android.webkit.WebSettings.LOAD_NO_CACHE);
        getBridge().getWebView().clearCache(true);
        getBridge().getWebView().reload();
    }

    @CapacitorPlugin(name = "ReportPrint")
    public static class ReportPrintPlugin extends Plugin {
        @PluginMethod
        public void saveBackup(PluginCall call) {
            String data = call.getString("data");
            if (data == null) { call.reject("Missing backup"); return; }
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("application/json");
            intent.putExtra(Intent.EXTRA_TITLE, call.getString("filename", "bp-note-backup.json"));
            try { startActivityForResult(call, intent, "backupResult"); }
            catch (Exception e) { call.reject("Unable to open file picker", e); }
        }

        @ActivityCallback
        private void backupResult(PluginCall call, ActivityResult result) {
            if (call == null) return;
            if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
                call.reject("cancelled"); return;
            }
            try (OutputStream out = getContext().getContentResolver().openOutputStream(result.getData().getData(), "wt")) {
                if (out == null) { call.reject("Unable to open file"); return; }
                out.write(call.getString("data", "").getBytes(StandardCharsets.UTF_8));
                out.flush();
                call.resolve();
            } catch (Exception e) { call.reject("Unable to save backup", e); }
        }

        @PluginMethod
        public void print(PluginCall call) {
            getActivity().runOnUiThread(() -> {
                try {
                    PrintManager manager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                    if (manager == null) {
                        call.reject("Print service unavailable");
                        return;
                    }
                    manager.print("혈압 진료 리포트",
                        getBridge().getWebView().createPrintDocumentAdapter("혈압 진료 리포트"),
                        new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
                    call.resolve();
                } catch (Exception e) {
                    call.reject("Unable to open print dialog", e);
                }
            });
        }
    }
}
