package com.bpnote.app;

import android.os.Bundle;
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
    }

    @CapacitorPlugin(name = "ReportPrint")
    public static class ReportPrintPlugin extends Plugin {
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
