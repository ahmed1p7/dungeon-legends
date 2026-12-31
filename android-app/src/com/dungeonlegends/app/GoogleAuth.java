package com.dungeonlegends.app;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.webkit.JavascriptInterface;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Iterator;

import javax.crypto.Cipher;
import javax.crypto.spec.SecretKeySpec;

/**
 * تسجيل الدخول بحساب جوجل — تدفق OAuth2 أصلي بـ PKCE عبر متصفح الجهاز
 * (جوجل تمنع نافذة الدخول داخل WebView، لذا يُفتح المتصفح ثم يعيد التطبيق
 * النتيجة عبر رابط مخصص dungeonlegends://oauth2callback).
 *
 * الإعداد المطلوب (SETUP.md):
 *   ضع Web Client ID من Google Cloud Console في
 *   assets/www/google-client-id.txt (سطر واحد) — ثم أعد بناء التطبيق.
 */
public class GoogleAuth {

    private static final String REDIRECT_URI = "dungeonlegends://oauth2callback";
    private static final String TOKEN_URL = "https://oauth2.googleapis.com/token";
    private static final String AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
    private static final String PREF_FILE = "dl_auth_prefs";

    private final Activity activity;
    private final Handler handler = new Handler(Looper.getMainLooper());

    /* PKCE state */
    private String codeVerifier;
    private String stateToken;

    public GoogleAuth(Activity activity) {
        this.activity = activity;
    }

    /** JS bridge: available always — signIn opens the browser */
    @JavascriptInterface
    public boolean isConfigured() {
        return !getClientId().isEmpty();
    }

    @JavascriptInterface
    public String getSavedAccount() {
        try {
            android.content.SharedPreferences sp =
                    activity.getSharedPreferences(PREF_FILE, Activity.MODE_PRIVATE);
            String enc = sp.getString("account", null);
            if (enc == null) return null;
            return decrypt(enc);
        } catch (Exception e) {
            return null;
        }
    }

    @JavascriptInterface
    public void signIn() {
        handler.post(new Runnable() {
            @Override public void run() {
                openBrowser();
            }
        });
    }

    @JavascriptInterface
    public void signOut() {
        handler.post(new Runnable() {
            @Override public void run() {
                activity.getSharedPreferences(PREF_FILE, Activity.MODE_PRIVATE)
                        .edit().clear().apply();
            }
        });
    }

    private String getClientId() {
        try {
            java.io.InputStream is = activity.getAssets().open("www/google-client-id.txt");
            BufferedReader r = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
            String id = r.readLine();
            r.close();
            return id == null ? "" : id.trim();
        } catch (Exception e) {
            return "";
        }
    }

    private void openBrowser() {
        String clientId = getClientId();
        if (clientId.isEmpty()) {
            notifyJs("{\"error\":\"not_configured\"}");
            return;
        }
        try {
            codeVerifier = random64();
            String challenge = s256(codeVerifier);
            stateToken = random16();

            String redirect = "com.googleusercontent.apps." + clientId.split("\\.")[0] + ":/oauth2redirect";
            if (clientId.matches(".*\\.apps\\.googleusercontent\\.com")) {
                redirect = clientId.replace(".apps.googleusercontent.com", "") + ":/oauth2redirect";
            }

            String url = AUTH_URL
                    + "?client_id=" + URLEncoder.encode(clientId, "UTF-8")
                    + "&redirect_uri=" + URLEncoder.encode(redirect, "UTF-8")
                    + "&response_type=code"
                    + "&scope=" + URLEncoder.encode("openid email profile", "UTF-8")
                    + "&code_challenge=" + URLEncoder.encode(challenge, "UTF-8")
                    + "&code_challenge_method=S256"
                    + "&state=" + URLEncoder.encode(stateToken, "UTF-8");

            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            activity.startActivity(i);
        } catch (Exception e) {
            notifyJs("{\"error\":\"" + e.getMessage() + "\"}");
        }
    }

    /** MainActivity يستدعي هذه عند العودة من المتصفح */
    public void onOAuthRedirect(Uri uri) {
        try {
            String error = uri.getQueryParameter("error");
            if (error != null) {
                notifyJs("{\"error\":\"" + error + "\"}");
                return;
            }
            final String code = uri.getQueryParameter("code");
            final String state = uri.getQueryParameter("state");
            if (code == null || state == null || !state.equals(stateToken)) {
                notifyJs("{\"error\":\"state_mismatch\"}");
                return;
            }
            new Thread(new Runnable() {
                @Override public void run() {
                    exchangeCode(code);
                }
            }).start();
        } catch (Exception e) {
            notifyJs("{\"error\":\"" + e.getMessage() + "\"}");
        }
    }

    private void exchangeCode(String code) {
        try {
            String clientId = getClientId();
            String redirect = clientId.replace(".apps.googleusercontent.com", "") + ":/oauth2redirect";
            String body = "code=" + URLEncoder.encode(code, "UTF-8")
                    + "&client_id=" + URLEncoder.encode(clientId, "UTF-8")
                    + "&redirect_uri=" + URLEncoder.encode(redirect, "UTF-8")
                    + "&grant_type=authorization_code"
                    + "&code_verifier=" + URLEncoder.encode(codeVerifier, "UTF-8");

            HttpURLConnection c = (HttpURLConnection) new URL(TOKEN_URL).openConnection();
            c.setRequestMethod("POST");
            c.setDoOutput(true);
            c.setRequestProperty("Content-Type", "application/x-www-form-urlencoded");
            c.getOutputStream().write(body.getBytes(StandardCharsets.UTF_8));

            BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = r.readLine()) != null) sb.append(line);
            r.close();

            JSONObject resp = new JSONObject(sb.toString());
            String idToken = resp.getString("id_token");
            String[] parts = idToken.split("\\.");
            if (parts.length < 2) throw new IllegalStateException("bad id_token");
            byte[] payload = Base64.decode(parts[1], Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
            JSONObject claims = new JSONObject(new String(payload, StandardCharsets.UTF_8));

            JSONObject account = new JSONObject();
            account.put("sub", claims.optString("sub"));
            account.put("name", claims.optString("name", claims.optString("email", "Player")));
            account.put("email", claims.optString("email", ""));
            account.put("picture", claims.optString("picture", ""));
            saveAccount(account);
            notifyJs(account.toString());
        } catch (Exception e) {
            notifyJs("{\"error\":\"" + e.getMessage() + "\"}");
        }
    }

    private void saveAccount(JSONObject account) {
        try {
            String enc = encrypt(account.toString());
            activity.getSharedPreferences(PREF_FILE, Activity.MODE_PRIVATE)
                    .edit().putString("account", enc).apply();
        } catch (Exception e) { /* ignore */ }
    }

    private void notifyJs(final String json) {
        handler.post(new Runnable() {
            @Override public void run() {
                if (MainActivity.webView != null) {
                    MainActivity.webView.evaluateJavascript(
                            "window.onGoogleSignedIn && window.onGoogleSignedIn(" + json + ");", null);
                }
            }
        });
    }

    /* ---- PKCE helpers ---- */
    private static String random64() {
        SecureRandom r = new SecureRandom();
        byte[] buf = new byte[48];
        r.nextBytes(buf);
        return Base64.encodeToString(buf, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING).trim();
    }

    private static String random16() {
        SecureRandom r = new SecureRandom();
        byte[] buf = new byte[16];
        r.nextBytes(buf);
        return Base64.encodeToString(buf, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING).trim();
    }

    private static String s256(String verifier) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] digest = md.digest(verifier.getBytes(StandardCharsets.US_ASCII));
            return Base64.encodeToString(digest, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING).trim();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    /* ---- تخزين محلي مشفّر بسيط لحساب جوجل ---- */
    private static byte[] keyFromPrefs(Activity activity) {
        android.content.SharedPreferences sp =
                activity.getSharedPreferences(PREF_FILE, Activity.MODE_PRIVATE);
        String k = sp.getString("k", null);
        if (k == null) {
            SecureRandom r = new SecureRandom();
            byte[] buf = new byte[16];
            r.nextBytes(buf);
            k = Base64.encodeToString(buf, Base64.NO_WRAP);
            sp.edit().putString("k", k).apply();
        }
        return Base64.decode(k, Base64.NO_WRAP);
    }

    private String encrypt(String plain) throws Exception {
        SecretKeySpec ks = new SecretKeySpec(keyFromPrefs(activity), "AES");
        Cipher c = Cipher.getInstance("AES");
        c.init(Cipher.ENCRYPT_MODE, ks);
        return Base64.encodeToString(c.doFinal(plain.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
    }

    private String decrypt(String enc) throws Exception {
        SecretKeySpec ks = new SecretKeySpec(keyFromPrefs(activity), "AES");
        Cipher c = Cipher.getInstance("AES");
        c.init(Cipher.DECRYPT_MODE, ks);
        return new String(c.doFinal(Base64.decode(enc, Base64.NO_WRAP)), StandardCharsets.UTF_8);
    }
}
