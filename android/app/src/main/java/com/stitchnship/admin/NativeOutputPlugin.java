package com.stitchnship.admin;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Printing and saving files from the app. A WebView ignores window.print() and blob downloads, so the web code calls this instead:
 * - printHtml: the Android print dialog for an HTML document (print, or "Save as PDF").
 * - printPdf: the same dialog for a PDF file (CN slips).
 * - saveFile: put a file in the app's cache and hand it to the "Open with / Share" chooser (loadsheets, exports, order lists).
 */
@CapacitorPlugin(name = "NativeOutput")
public class NativeOutputPlugin extends Plugin {

    /** Held while the print job is being prepared so the WebView is not garbage collected. */
    private WebView printView;

    private static String safeName(String name, String fallback) {
        String n = name == null ? "" : name.replaceAll("[^A-Za-z0-9._\\- ]", "_").trim();
        return n.isEmpty() ? fallback : n;
    }

    @PluginMethod
    public void printHtml(final PluginCall call) {
        final String html = call.getString("html");
        final String title = safeName(call.getString("title"), "Document");
        if (html == null || html.isEmpty()) {
            call.reject("Nothing to print.");
            return;
        }
        getActivity().runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    final WebView view = new WebView(getActivity());
                    printView = view;
                    view.getSettings().setJavaScriptEnabled(false);
                    view.setWebViewClient(new WebViewClient() {
                        @Override
                        public void onPageFinished(WebView v, String url) {
                            try {
                                PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                                PrintDocumentAdapter adapter = v.createPrintDocumentAdapter(title);
                                pm.print(title, adapter, new PrintAttributes.Builder().build());
                                call.resolve();
                            } catch (Exception e) {
                                call.reject("Could not open the print dialog: " + e.getMessage());
                            }
                            printView = null;
                        }
                    });
                    view.loadDataWithBaseURL("https://localhost/", html, "text/html", "UTF-8", null);
                } catch (Exception e) {
                    printView = null;
                    call.reject("Could not prepare the print: " + e.getMessage());
                }
            }
        });
    }

    @PluginMethod
    public void printPdf(final PluginCall call) {
        final String data = call.getString("data");
        final String title = safeName(call.getString("title"), "Document");
        if (data == null || data.isEmpty()) {
            call.reject("Nothing to print.");
            return;
        }
        try {
            final File file = writeCache(safeName(title, "print") + ".pdf", data);
            getActivity().runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        PrintManager pm = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
                        pm.print(title, new PdfAdapter(file, title), new PrintAttributes.Builder().build());
                        call.resolve();
                    } catch (Exception e) {
                        call.reject("Could not open the print dialog: " + e.getMessage());
                    }
                }
            });
        } catch (Exception e) {
            call.reject("Could not prepare the print: " + e.getMessage());
        }
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        String data = call.getString("data");
        String name = safeName(call.getString("name"), "file");
        String mime = call.getString("mime", "application/octet-stream");
        if (data == null || data.isEmpty()) {
            call.reject("The file is empty.");
            return;
        }
        try {
            File file = writeCache(name, data);
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(mime);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.putExtra(Intent.EXTRA_SUBJECT, name);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, name);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(chooser);
            JSObject res = new JSObject();
            res.put("name", name);
            call.resolve(res);
        } catch (Exception e) {
            call.reject("Could not save the file: " + e.getMessage());
        }
    }

    /** Decode base64 into cache/output/<name>; old files from earlier shares are cleared first. */
    private File writeCache(String name, String base64) throws IOException {
        File dir = new File(getContext().getCacheDir(), "output");
        if (dir.exists()) {
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) f.delete();
        } else {
            dir.mkdirs();
        }
        File file = new File(dir, name);
        byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
        OutputStream out = new FileOutputStream(file);
        try {
            out.write(bytes);
        } finally {
            out.close();
        }
        return file;
    }

    /** Hands an existing PDF file to the print framework unchanged. */
    private static class PdfAdapter extends PrintDocumentAdapter {
        private final File file;
        private final String title;

        PdfAdapter(File file, String title) {
            this.file = file;
            this.title = title;
        }

        @Override
        public void onLayout(PrintAttributes oldAttributes, PrintAttributes newAttributes, CancellationSignal signal, LayoutResultCallback callback, Bundle extras) {
            if (signal.isCanceled()) {
                callback.onLayoutCancelled();
                return;
            }
            PrintDocumentInfo info = new PrintDocumentInfo.Builder(title + ".pdf")
                .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT)
                .setPageCount(PrintDocumentInfo.PAGE_COUNT_UNKNOWN)
                .build();
            callback.onLayoutFinished(info, true);
        }

        @Override
        public void onWrite(PageRange[] pages, ParcelFileDescriptor destination, CancellationSignal signal, WriteResultCallback callback) {
            InputStream in = null;
            OutputStream out = null;
            try {
                in = new FileInputStream(file);
                out = new FileOutputStream(destination.getFileDescriptor());
                byte[] buf = new byte[16384];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                callback.onWriteFinished(new PageRange[] { PageRange.ALL_PAGES });
            } catch (Exception e) {
                callback.onWriteFailed(e.getMessage());
            } finally {
                try { if (in != null) in.close(); } catch (IOException ignored) { }
                try { if (out != null) out.close(); } catch (IOException ignored) { }
            }
        }
    }
}
