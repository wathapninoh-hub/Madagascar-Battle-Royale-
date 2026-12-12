package mg.battleroyale.game;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.util.Locale;

/**
 * Petit serveur HTTP local (127.0.0.1, port ephemere) qui sert les fichiers du jeu.
 * Pourquoi : la WebView d'Android BLOQUE les modules ES depuis file:///android_asset.
 * En servant le jeu en http://127.0.0.1:PORT/, les modules ES fonctionnent
 * comme sur un vrai site web. Aucune permission reseau externe : tout reste
 * en boucle locale.
 */
public class LocalHttpServer {
    public interface AssetProvider {
        /** Octets de l'asset, ou null si absent. */
        byte[] load(String path) throws IOException;
    }

    private final AssetProvider provider;
    private ServerSocket server;
    private Thread acceptThread;
    private volatile boolean running;

    public LocalHttpServer(AssetProvider provider) {
        this.provider = provider;
    }

    /** Demarre sur 127.0.0.1, port ephemere. Retourne le port choisi. */
    public int start() throws IOException {
        server = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
        running = true;
        acceptThread = new Thread(new Runnable() {
            @Override
            public void run() {
                while (running) {
                    try {
                        final Socket s = server.accept();
                        new Thread(new Runnable() {
                            @Override
                            public void run() {
                                handle(s);
                            }
                        }).start();
                    } catch (IOException e) {
                        if (running) {
                            // ignorer, la boucle continue
                        }
                    }
                }
            }
        });
        acceptThread.setDaemon(true);
        acceptThread.start();
        return server.getLocalPort();
    }

    public void stop() {
        running = false;
        try {
            if (server != null) server.close();
        } catch (IOException ignored) {
        }
    }

    private void handle(Socket s) {
        try (Socket sock = s;
             BufferedReader in = new BufferedReader(new InputStreamReader(sock.getInputStream(), "UTF-8"));
             OutputStream out = sock.getOutputStream()) {
            String line = in.readLine();
            if (line == null) return;
            String[] parts = line.split(" ");
            if (parts.length < 2 || !"GET".equals(parts[0])) {
                send(out, 405, "text/plain", "Method Not Allowed".getBytes("UTF-8"));
                return;
            }
            String h;
            while ((h = in.readLine()) != null && !h.isEmpty()) {
                // ignorer les headers
            }
            String rawPath = parts[1];
            int q = rawPath.indexOf('?');
            if (q >= 0) rawPath = rawPath.substring(0, q);
            String path = URLDecoder.decode(rawPath, "UTF-8");
            if (path.equals("/")) path = "/index.html";
            if (path.contains("..")) {
                send(out, 403, "text/plain", "Forbidden".getBytes("UTF-8"));
                return;
            }
            String assetPath = path.startsWith("/") ? path.substring(1) : path;
            byte[] data;
            try {
                data = provider.load(assetPath);
            } catch (IOException e) {
                data = null;
            }
            if (data == null) {
                send(out, 404, "text/plain", "Not Found".getBytes("UTF-8"));
                return;
            }
            send(out, 200, mime(assetPath), data);
        } catch (Exception ignored) {
        }
    }

    private static void send(OutputStream out, int code, String mime, byte[] data) throws IOException {
        String status = code == 200 ? "OK" : code == 404 ? "Not Found" : code == 403 ? "Forbidden" : "Error";
        String head = "HTTP/1.1 " + code + " " + status + "\r\n"
                + "Content-Type: " + mime + "\r\n"
                + "Content-Length: " + data.length + "\r\n"
                + "Connection: close\r\n\r\n";
        out.write(head.getBytes("UTF-8"));
        out.write(data);
        out.flush();
    }

    static String mime(String path) {
        String p = path.toLowerCase(Locale.US);
        if (p.endsWith(".html") || p.endsWith(".htm")) return "text/html; charset=utf-8";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript; charset=utf-8";
        if (p.endsWith(".css")) return "text/css; charset=utf-8";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".glb")) return "model/gltf-binary";
        if (p.endsWith(".gltf")) return "model/gltf+json";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".gif")) return "image/gif";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".ico")) return "image/x-icon";
        if (p.endsWith(".mp3")) return "audio/mpeg";
        if (p.endsWith(".wav")) return "audio/wav";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".woff")) return "font/woff";
        if (p.endsWith(".ttf")) return "font/ttf";
        return "application/octet-stream";
    }
}
