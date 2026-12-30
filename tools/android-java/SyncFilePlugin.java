package io.github.doonoo.rapidrecall;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;

/**
 * Zero-dependency Android Storage Access Framework (SAF) sync plugin for Rapid Recall.
 * Supports persistent folder sync (ACTION_OPEN_DOCUMENT_TREE for Syncthing / Nextcloud / local)
 * and persistent single-file sync (ACTION_CREATE_DOCUMENT / ACTION_OPEN_DOCUMENT for Google Drive,
 * Dropbox, OneDrive, Syncthing, etc.) with full binary (.zip / media) support and no extra permissions.
 */
@CapacitorPlugin(name = "SyncFile")
public class SyncFilePlugin extends Plugin {
    private static final int MAX_BYTES = 150 * 1024 * 1024;
    private final ExecutorService io = Executors.newSingleThreadExecutor();

    @Override
    protected void handleOnDestroy() {
        io.shutdownNow();
        super.handleOnDestroy();
    }

    private void runIo(PluginCall call, Runnable task) {
        if (io.isShutdown()) {
            call.reject("Sync plugin is closed");
            return;
        }
        try {
            io.execute(task);
        } catch (RejectedExecutionException e) {
            call.reject("Sync plugin is closed", e);
        }
    }

    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION |
            Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
            Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION |
            Intent.FLAG_GRANT_PREFIX_URI_PERMISSION
        );
        try {
            startActivityForResult(call, intent, "onPickFolderResult");
        } catch (Exception e) {
            call.reject("No folder picker available: " + e.getMessage(), e);
        }
    }

    @ActivityCallback
    private void onPickFolderResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = extractUri(result);
        if (uri == null) {
            resolveCancelled(call);
            return;
        }
        takePersistable(getContext().getContentResolver(), result.getData(), uri);
        JSObject out = new JSObject();
        out.put("cancelled", false);
        out.put("uri", uri.toString());
        out.put("name", queryTreeName(getContext().getContentResolver(), uri));
        call.resolve(out);
    }

    @PluginMethod
    public void pickSyncFile(PluginCall call) {
        String mode = call.getString("mode", "open");
        Intent intent;
        if ("create".equals(mode)) {
            intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.setType(call.getString("mimeType", "application/json"));
            intent.putExtra(Intent.EXTRA_TITLE, call.getString("suggestedName", "rapid-recall-sync.json"));
        } else {
            intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.setType("*/*");
        }
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.addFlags(
            Intent.FLAG_GRANT_READ_URI_PERMISSION |
            Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
            Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
        );
        try {
            startActivityForResult(call, intent, "onPickSyncFileResult");
        } catch (Exception e) {
            call.reject("No file picker available: " + e.getMessage(), e);
        }
    }

    @ActivityCallback
    private void onPickSyncFileResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = extractUri(result);
        if (uri == null) {
            resolveCancelled(call);
            return;
        }
        ContentResolver resolver = getContext().getContentResolver();
        takePersistable(resolver, result.getData(), uri);
        JSObject out = new JSObject();
        out.put("cancelled", false);
        out.put("uri", uri.toString());
        out.put("name", queryDisplayName(resolver, uri, "rapid-recall-sync.json"));
        call.resolve(out);
    }

    @PluginMethod
    public void saveOneTime(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(call.getString("mimeType", "application/octet-stream"));
        intent.putExtra(Intent.EXTRA_TITLE, call.getString("suggestedName", "rapid-recall-sync.zip"));
        try {
            startActivityForResult(call, intent, "onSaveOneTimeResult");
        } catch (Exception e) {
            call.reject("No file picker available: " + e.getMessage(), e);
        }
    }

    @ActivityCallback
    private void onSaveOneTimeResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = extractUri(result);
        if (uri == null) {
            resolveCancelled(call);
            return;
        }
        final String data = call.getString("data", "");
        final String encoding = call.getString("encoding", "utf8");
        final ContentResolver resolver = getContext().getContentResolver();
        runIo(call, () -> {
            try {
                byte[] bytes = decodePayload(data, encoding);
                writeBytes(resolver, uri, bytes);
                JSObject out = new JSObject();
                out.put("cancelled", false);
                out.put("uri", uri.toString());
                out.put("name", queryDisplayName(resolver, uri, "rapid-recall-sync.zip"));
                call.resolve(out);
            } catch (Exception e) {
                call.reject("Save failed: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void readFile(PluginCall call) {
        String rawUri = call.getString("uri");
        if (rawUri == null || rawUri.isEmpty()) {
            call.reject("Missing uri");
            return;
        }
        final Uri uri = Uri.parse(rawUri);
        final String encoding = call.getString("encoding", "utf8");
        final ContentResolver resolver = getContext().getContentResolver();
        runIo(call, () -> {
            try {
                byte[] bytes = readBytes(resolver, uri);
                JSObject out = new JSObject();
                out.put("data", encodePayload(bytes, encoding));
                out.put("size", bytes.length);
                out.put("name", queryDisplayName(resolver, uri, "rapid-recall-sync.json"));
                call.resolve(out);
            } catch (Exception e) {
                call.reject("Read failed: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void writeFile(PluginCall call) {
        String rawUri = call.getString("uri");
        if (rawUri == null || rawUri.isEmpty()) {
            call.reject("Missing uri");
            return;
        }
        final Uri uri = Uri.parse(rawUri);
        final String data = call.getString("data", "");
        final String encoding = call.getString("encoding", "utf8");
        final ContentResolver resolver = getContext().getContentResolver();
        runIo(call, () -> {
            try {
                writeBytes(resolver, uri, decodePayload(data, encoding));
                JSObject out = new JSObject();
                out.put("ok", true);
                call.resolve(out);
            } catch (Exception e) {
                call.reject("Write failed: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void readTreeSync(PluginCall call) {
        String rawTree = call.getString("treeUri");
        String filename = call.getString("filename", "rapid-recall-sync.json");
        if (rawTree == null || rawTree.isEmpty()) {
            call.reject("Missing treeUri");
            return;
        }
        final Uri treeUri = Uri.parse(rawTree);
        final ContentResolver resolver = getContext().getContentResolver();
        runIo(call, () -> {
            try {
                String rootId = DocumentsContract.getTreeDocumentId(treeUri);
                String childId = findChildId(resolver, treeUri, rootId, filename, false);
                JSObject out = new JSObject();
                if (childId == null) {
                    out.put("found", false);
                } else {
                    Uri fileUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, childId);
                    byte[] bytes = readBytes(resolver, fileUri);
                    out.put("found", true);
                    out.put("data", new String(bytes, StandardCharsets.UTF_8));
                }
                call.resolve(out);
            } catch (Exception e) {
                call.reject("Folder read failed: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void writeTreeSync(PluginCall call) {
        String rawTree = call.getString("treeUri");
        String filename = call.getString("filename", "rapid-recall-sync.json");
        String data = call.getString("data", "");
        if (rawTree == null || rawTree.isEmpty()) {
            call.reject("Missing treeUri");
            return;
        }
        final Uri treeUri = Uri.parse(rawTree);
        final ContentResolver resolver = getContext().getContentResolver();
        runIo(call, () -> {
            try {
                String rootId = DocumentsContract.getTreeDocumentId(treeUri);
                Uri fileUri = findOrCreateChild(resolver, treeUri, rootId, filename, "application/json");
                writeBytes(resolver, fileUri, data.getBytes(StandardCharsets.UTF_8));
                JSObject out = new JSObject();
                out.put("ok", true);
                call.resolve(out);
            } catch (Exception e) {
                call.reject("Folder write failed: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void listTreeMedia(PluginCall call) {
        String rawTree = call.getString("treeUri");
        if (rawTree == null || rawTree.isEmpty()) {
            call.reject("Missing treeUri");
            return;
        }
        final Uri treeUri = Uri.parse(rawTree);
        final ContentResolver resolver = getContext().getContentResolver();
        runIo(call, () -> {
            try {
                String rootId = DocumentsContract.getTreeDocumentId(treeUri);
                String mediaId = findChildId(resolver, treeUri, rootId, "media", true);
                JSArray files = new JSArray();
                if (mediaId != null) {
                    Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, mediaId);
                    String[] proj = new String[]{
                        DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                        DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                        DocumentsContract.Document.COLUMN_MIME_TYPE
                    };
                    try (Cursor c = resolver.query(childrenUri, proj, null, null, null)) {
                        if (c != null) {
                            int idIdx = colIdx(c, DocumentsContract.Document.COLUMN_DOCUMENT_ID, 0);
                            int nameIdx = colIdx(c, DocumentsContract.Document.COLUMN_DISPLAY_NAME, 1);
                            int mimeIdx = colIdx(c, DocumentsContract.Document.COLUMN_MIME_TYPE, 2);
                            while (c.moveToNext()) {
                                String id = c.getString(idIdx);
                                String name = c.getString(nameIdx);
                                String mime = c.getString(mimeIdx);
                                if (id == null || name == null || DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) continue;
                                JSObject entry = new JSObject();
                                entry.put("name", name);
                                entry.put("uri", DocumentsContract.buildDocumentUriUsingTree(treeUri, id).toString());
                                files.put(entry);
                            }
                        }
                    }
                }
                JSObject out = new JSObject();
                out.put("files", files);
                call.resolve(out);
            } catch (Exception e) {
                call.reject("List media failed: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void writeTreeMedia(PluginCall call) {
        String rawTree = call.getString("treeUri");
        String filename = call.getString("filename");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        String data = call.getString("data", "");
        if (rawTree == null || rawTree.isEmpty() || filename == null || filename.isEmpty()) {
            call.reject("Missing treeUri or filename");
            return;
        }
        final Uri treeUri = Uri.parse(rawTree);
        final ContentResolver resolver = getContext().getContentResolver();
        runIo(call, () -> {
            try {
                String rootId = DocumentsContract.getTreeDocumentId(treeUri);
                String mediaId = findChildId(resolver, treeUri, rootId, "media", true);
                if (mediaId == null) {
                    Uri rootDocUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, rootId);
                    Uri createdDir = DocumentsContract.createDocument(
                        resolver, rootDocUri, DocumentsContract.Document.MIME_TYPE_DIR, "media"
                    );
                    if (createdDir == null) throw new IOException("Cannot create media folder");
                    mediaId = DocumentsContract.getDocumentId(createdDir);
                }
                Uri fileUri = findOrCreateChild(resolver, treeUri, mediaId, filename, mimeType);
                writeBytes(resolver, fileUri, Base64.decode(data, Base64.DEFAULT));
                JSObject out = new JSObject();
                out.put("ok", true);
                call.resolve(out);
            } catch (Exception e) {
                call.reject("Write media failed: " + e.getMessage(), e);
            }
        });
    }

    @PluginMethod
    public void releaseUri(PluginCall call) {
        String rawUri = call.getString("uri");
        if (rawUri != null && !rawUri.isEmpty()) {
            try {
                getContext().getContentResolver().releasePersistableUriPermission(
                    Uri.parse(rawUri),
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                );
            } catch (Exception ignored) {}
        }
        JSObject out = new JSObject();
        out.put("ok", true);
        call.resolve(out);
    }

    private static void resolveCancelled(PluginCall call) {
        JSObject out = new JSObject();
        out.put("cancelled", true);
        call.resolve(out);
    }

    private static Uri extractUri(ActivityResult result) {
        if (result == null || result.getResultCode() != Activity.RESULT_OK) return null;
        Intent data = result.getData();
        return data != null ? data.getData() : null;
    }

    private static void takePersistable(ContentResolver resolver, Intent data, Uri uri) {
        int granted = (data != null ? data.getFlags() : 0) &
            (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        if (granted == 0) {
            granted = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
        }
        try {
            resolver.takePersistableUriPermission(uri, granted);
        } catch (SecurityException e) {
            try {
                resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (SecurityException ignored) {}
        }
    }

    private static int colIdx(Cursor c, String colName, int fallback) {
        int idx = c.getColumnIndex(colName);
        return idx >= 0 ? idx : fallback;
    }

    private static String findChildId(ContentResolver resolver, Uri treeUri, String parentDocId, String targetName, boolean wantDir) {
        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId);
        String[] proj = new String[]{
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE
        };
        try (Cursor c = resolver.query(childrenUri, proj, null, null, null)) {
            if (c != null) {
                int idIdx = colIdx(c, DocumentsContract.Document.COLUMN_DOCUMENT_ID, 0);
                int nameIdx = colIdx(c, DocumentsContract.Document.COLUMN_DISPLAY_NAME, 1);
                int mimeIdx = colIdx(c, DocumentsContract.Document.COLUMN_MIME_TYPE, 2);
                while (c.moveToNext()) {
                    String id = c.getString(idIdx);
                    String name = c.getString(nameIdx);
                    String mime = c.getString(mimeIdx);
                    boolean isDir = DocumentsContract.Document.MIME_TYPE_DIR.equals(mime);
                    if (id != null && targetName.equals(name) && isDir == wantDir) return id;
                }
            }
        }
        return null;
    }

    private static Uri findOrCreateChild(ContentResolver resolver, Uri treeUri, String parentDocId, String filename, String mimeType) throws IOException {
        String existingId = findChildId(resolver, treeUri, parentDocId, filename, false);
        if (existingId != null) return DocumentsContract.buildDocumentUriUsingTree(treeUri, existingId);
        Uri parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, parentDocId);
        Uri created = DocumentsContract.createDocument(resolver, parentUri, mimeType, filename);
        if (created == null) throw new IOException("Cannot create " + filename);
        return created;
    }

    private static byte[] decodePayload(String data, String encoding) {
        if ("base64".equals(encoding)) return Base64.decode(data, Base64.DEFAULT);
        return data.getBytes(StandardCharsets.UTF_8);
    }

    private static String encodePayload(byte[] bytes, String encoding) {
        if ("base64".equals(encoding)) return Base64.encodeToString(bytes, Base64.NO_WRAP);
        return new String(bytes, StandardCharsets.UTF_8);
    }

    private static byte[] readBytes(ContentResolver resolver, Uri uri) throws IOException {
        try (InputStream in = resolver.openInputStream(uri)) {
            if (in == null) throw new IOException("Cannot open input stream");
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            byte[] chunk = new byte[16384];
            long total = 0;
            int n;
            while ((n = in.read(chunk)) != -1) {
                total += n;
                if (total > MAX_BYTES) throw new IOException("File too large");
                buf.write(chunk, 0, n);
            }
            return buf.toByteArray();
        }
    }

    private static void writeBytes(ContentResolver resolver, Uri uri, byte[] bytes) throws IOException {
        OutputStream out = null;
        Exception last = null;
        for (String mode : new String[]{"wt", "rwt", "w"}) {
            try {
                out = resolver.openOutputStream(uri, mode);
                if (out != null) break;
            } catch (Exception e) {
                last = e;
            }
        }
        if (out == null) {
            if (last instanceof IOException) throw (IOException) last;
            throw new IOException("Cannot open output stream", last);
        }
        try (OutputStream stream = out) {
            if (stream instanceof FileOutputStream) {
                try {
                    ((FileOutputStream) stream).getChannel().truncate(0);
                } catch (Exception ignored) {}
            }
            stream.write(bytes);
            stream.flush();
        }
    }

    private static String queryDisplayName(ContentResolver resolver, Uri uri, String fallback) {
        try (Cursor c = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (c != null && c.moveToFirst()) {
                int idx = colIdx(c, OpenableColumns.DISPLAY_NAME, 0);
                String name = c.getString(idx);
                if (name != null && !name.trim().isEmpty()) return name;
            }
        } catch (Exception ignored) {}
        String seg = uri.getLastPathSegment();
        if (seg != null && !seg.isEmpty()) {
            int slash = seg.lastIndexOf('/');
            return slash >= 0 ? seg.substring(slash + 1) : seg;
        }
        return fallback;
    }

    private static String queryTreeName(ContentResolver resolver, Uri treeUri) {
        try {
            String docId = DocumentsContract.getTreeDocumentId(treeUri);
            Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
            String name = queryDisplayName(resolver, docUri, "");
            if (!name.isEmpty()) return name;
            if (docId != null && !docId.isEmpty()) {
                int cut = Math.max(docId.lastIndexOf('/'), docId.lastIndexOf(':'));
                return cut >= 0 && cut + 1 < docId.length() ? docId.substring(cut + 1) : docId;
            }
        } catch (Exception ignored) {}
        return "sync folder";
    }
}
