package kz.aziz.morskoiboi;

import android.content.Context;
import android.os.Build;
import android.util.Base64;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * То же, что server.cs и desktop/server.js: файлы игры, поиск игр в сети, пересылка ходов.
 * Наружу ничего не отправляет, читает только файлы игры из приложения.
 */
final class SeaServer {
    private static final int FIND = 41808;
    private static final String UID = UUID.randomUUID().toString().replace("-", "").substring(0, 12);
    private static final Object GATE = new Object(), SCAN = new Object();
    private static final List<Room> rooms = new ArrayList<>();
    private static final Map<String, Found> found = new HashMap<>();
    private static final Map<String, String> types = new HashMap<>();
    private static long scanned = 0;
    private static int port = 0;
    private static Context ctx;

    private static final class Room {
        String id, name, map, w;
        boolean started;
        final Peer[] p = new Peer[2];
    }

    private static final class Found {
        String host, id, name, map, w;
        long seen;
    }

    private static final class Peer {
        final OutputStream out;
        Peer(OutputStream o) { out = o; }
    }

    static synchronized int start(Context c) {
        if (port > 0) return port;
        ctx = c;
        types.put(".html", "text/html; charset=utf-8");
        types.put(".js", "text/javascript; charset=utf-8");
        types.put(".css", "text/css; charset=utf-8");
        types.put(".mp3", "audio/mpeg");
        types.put(".woff2", "font/woff2");
        types.put(".txt", "text/plain; charset=utf-8");
        for (int p = 8080; p < 8090; p++) {
            try {
                final ServerSocket s = new ServerSocket();
                s.bind(new InetSocketAddress("0.0.0.0", p), 64);
                port = p;
                run(() -> {
                    while (true) {
                        try {
                            final Socket k = s.accept();
                            run(() -> handle(k));
                        } catch (IOException e) {
                            nap(50);
                        }
                    }
                });
                run(SeaServer::answer);
                return port;
            } catch (IOException ignored) {}
        }
        return 0;
    }

    private static void run(Runnable r) {
        Thread t = new Thread(r);
        t.setDaemon(true);
        t.start();
    }

    private static void nap(long ms) {
        try { Thread.sleep(ms); } catch (InterruptedException ignored) {}
    }

    private static String clean(String v, int max) {
        StringBuilder b = new StringBuilder();
        if (v != null) for (char c : v.toCharArray())
            if (b.length() < max && (Character.isLetterOrDigit(c) || c == '-' || c == '_' || c == ' ')) b.append(c);
        return b.toString();
    }

    private static byte[] utf(String s) { return s.getBytes(StandardCharsets.UTF_8); }

    private static List<Room> open() {
        List<Room> l = new ArrayList<>();
        synchronized (GATE) { for (Room r : rooms) if (!r.started && r.p[0] != null) l.add(r); }
        return l;
    }

    // ---------- Поиск игр в сети ----------
    private static void answer() {
        while (true) {
            try (DatagramSocket u = new DatagramSocket(null)) {
                u.setReuseAddress(true);
                u.setBroadcast(true);
                u.bind(new InetSocketAddress("0.0.0.0", FIND));
                byte[] buf = new byte[512];
                while (true) {
                    DatagramPacket q = new DatagramPacket(buf, buf.length);
                    u.receive(q);
                    String m = new String(buf, 0, q.getLength(), StandardCharsets.UTF_8);
                    if (!m.startsWith("SEA?|") || m.equals("SEA?|" + UID)) continue;
                    for (Room r : open()) {
                        byte[] d = utf("SEA!|" + UID + "|" + port + "|" + r.id + "|" + r.map + "|" + r.w + "|" + r.name);
                        try { u.send(new DatagramPacket(d, d.length, q.getSocketAddress())); } catch (IOException ignored) {}
                    }
                }
            } catch (Exception e) {
                nap(2000);
            }
        }
    }

    private static List<InterfaceAddress> nets() {
        List<InterfaceAddress> l = new ArrayList<>();
        try {
            for (NetworkInterface n : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                // мобильный интернет не трогаем: у него нет широковещательного адреса
                if (!n.isUp() || n.isLoopback()) continue;
                for (InterfaceAddress a : n.getInterfaceAddresses())
                    if (a.getAddress() instanceof Inet4Address && a.getBroadcast() != null) l.add(a);
            }
        } catch (Exception ignored) {}
        return l;
    }

    private static void scan() {
        synchronized (SCAN) {
            if (System.currentTimeMillis() - scanned < 700) return;
            List<DatagramSocket> all = new ArrayList<>();
            byte[] ask = utf("SEA?|" + UID);
            for (InterfaceAddress a : nets()) {
                try {
                    DatagramSocket u = new DatagramSocket(new InetSocketAddress(a.getAddress(), 0));
                    all.add(u);
                    u.setBroadcast(true);
                    u.setSoTimeout(15);
                    u.send(new DatagramPacket(ask, ask.length, a.getBroadcast(), FIND));
                    u.send(new DatagramPacket(ask, ask.length, InetAddress.getByName("255.255.255.255"), FIND));
                } catch (IOException ignored) {}
            }
            byte[] buf = new byte[512];
            long end = System.currentTimeMillis() + 400;
            while (System.currentTimeMillis() < end) {
                if (all.isEmpty()) break;
                for (DatagramSocket u : all) {
                    try {
                        DatagramPacket q = new DatagramPacket(buf, buf.length);
                        u.receive(q);
                        String[] f = new String(buf, 0, q.getLength(), StandardCharsets.UTF_8).split("\\|", -1);
                        if (f.length != 7 || !f[0].equals("SEA!") || f[1].equals(UID)) continue;
                        int p = Integer.parseInt(f[2]);
                        if (p < 8080 || p > 8089) continue;
                        Found z = new Found();
                        z.host = q.getAddress().getHostAddress() + ":" + p;
                        z.id = clean(f[3], 16);
                        z.map = clean(f[4], 12);
                        z.w = clean(f[5], 12);
                        z.name = clean(f[6], 32);
                        z.seen = System.currentTimeMillis();
                        String key = clean(f[1], 16) + z.id;
                        if (found.size() < 50 || found.containsKey(key)) found.put(key, z);
                    } catch (SocketTimeoutException ignored) {
                    } catch (IOException | NumberFormatException ignored) {}
                }
            }
            for (DatagramSocket u : all) u.close();
            final long now = System.currentTimeMillis();
            found.values().removeIf(z -> now - z.seen > 2500);
            scanned = now;
        }
    }

    private static String item(String host, String id, String name, String map, String w) {
        return "{\"host\":\"" + host + "\",\"id\":\"" + id + "\",\"name\":\"" + name + "\",\"map\":\"" + map + "\",\"w\":\"" + w + "\"}";
    }

    private static String games(boolean local) {
        List<String> o = new ArrayList<>();
        for (Room r : open()) o.add(item("", r.id, r.name, r.map, r.w));
        if (local) {
            scan();
            synchronized (SCAN) { for (Found z : found.values()) o.add(item(z.host, z.id, z.name, z.map, z.w)); }
        }
        return "[" + String.join(",", o) + "]";
    }

    // ---------- Страницы ----------
    private static void handle(Socket c) {
        try {
            c.setTcpNoDelay(true);
            c.setSoTimeout(10000);
            DataInputStream in = new DataInputStream(new BufferedInputStream(c.getInputStream()));
            OutputStream out = c.getOutputStream();
            StringBuilder b = new StringBuilder();
            int x;
            while (b.length() < 16384 && (x = in.read()) >= 0) {
                b.append((char) x);
                int n = b.length();
                if (x == '\n' && n > 3 && b.charAt(n - 3) == '\n') break;
            }
            String[] lines = b.toString().split("\r\n");
            String[] q = lines[0].split(" ");
            if (q.length < 3 || !q[0].equals("GET")) { send(out, "405 Method Not Allowed", "text/plain", new byte[0]); return; }
            Map<String, String> h = new HashMap<>();
            for (int i = 1; i < lines.length; i++) {
                int k = lines[i].indexOf(':');
                if (k > 0) h.put(lines[i].substring(0, k).trim().toLowerCase(Locale.ROOT), lines[i].substring(k + 1).trim());
            }
            boolean local = c.getInetAddress().isLoopbackAddress();
            String path = URLDecoder.decode(q[1].split("\\?")[0].replace("+", "%2B"), "UTF-8");
            if (path.equals("/ws")) { play(in, out, c, h, q[1], local); return; }
            if (path.equals("/info")) {
                List<String> u = new ArrayList<>();
                for (InterfaceAddress a : nets()) u.add("\"http://" + a.getAddress().getHostAddress() + ":" + port + "\"");
                send(out, "200 OK", "application/json", utf("{\"game\":\"sea\",\"urls\":[" + String.join(",", u) + "]}"));
                return;
            }
            if (path.equals("/games")) { send(out, "200 OK", "application/json", utf(games(local))); return; }
            if (path.equals("/")) path = "/index.html";
            int dot = path.lastIndexOf('.');
            String type = dot < 0 ? null : types.get(path.substring(dot).toLowerCase(Locale.ROOT));
            if (type == null || path.contains("..") || path.contains("\\")) { send(out, "404 Not Found", "text/plain", utf("404")); return; }
            byte[] body;
            try (InputStream f = ctx.getAssets().open("public" + path)) {
                ByteArrayOutputStream o = new ByteArrayOutputStream();
                byte[] t = new byte[65536];
                int n;
                while ((n = f.read(t)) > 0) o.write(t, 0, n);
                body = o.toByteArray();
            } catch (IOException e) {
                send(out, "404 Not Found", "text/plain", utf("404"));
                return;
            }
            send(out, "200 OK", type, body);
        } catch (Exception ignored) {
        } finally {
            try { c.close(); } catch (IOException ignored) {}
        }
    }

    private static void send(OutputStream o, String code, String type, byte[] body) throws IOException {
        o.write(utf("HTTP/1.1 " + code + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.length
            + "\r\nCache-Control: no-cache\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n"));
        o.write(body);
        o.flush();
    }

    // ---------- Игра вдвоём ----------
    private static String arg(String url, String name) throws IOException {
        int i = url.indexOf('?');
        if (i >= 0) for (String p : url.substring(i + 1).split("&"))
            if (p.startsWith(name + "=")) return clean(URLDecoder.decode(p.substring(name.length() + 1), "UTF-8"), 16);
        return "";
    }

    private static void play(DataInputStream in, OutputStream out, Socket c, Map<String, String> h, String url, boolean local) throws Exception {
        String key = h.get("sec-websocket-key"), origin = h.get("origin");
        // чужой сайт, открытый в браузере, подключиться не сможет
        if (key == null || origin == null
            || !(origin.equals("http://" + h.get("host")) || origin.matches("http://(localhost|127\\.0\\.0\\.1):808\\d"))) {
            send(out, "403 Forbidden", "text/plain", new byte[0]);
            return;
        }
        String acc = Base64.encodeToString(MessageDigest.getInstance("SHA-1").digest(utf(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")), Base64.NO_WRAP);
        out.write(utf("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + acc + "\r\n\r\n"));
        out.flush();
        final Peer me = new Peer(out);
        Peer other = null;
        Room room = null;
        int n = 0;
        String join = arg(url, "join");
        synchronized (GATE) {
            if (!join.isEmpty()) {
                n = 1;
                for (Room r : rooms) if (r.id.equals(join) && !r.started && r.p[0] != null) room = r;
                if (room != null) { room.p[1] = me; room.started = true; other = room.p[0]; }
            } else if (rooms.size() < 16) {
                String ua = String.valueOf(h.get("user-agent"));
                room = new Room();
                room.id = UUID.randomUUID().toString().substring(0, 8);
                room.map = arg(url, "map");
                room.w = arg(url, "w");
                room.name = local ? clean(Build.MANUFACTURER + " " + Build.MODEL, 32)
                    : ua.contains("Android") || ua.contains("iPhone") ? "Телефон" : "Компьютер";
                room.p[0] = me;
                rooms.add(room);
            }
        }
        if (room == null) { text(me, "{\"t\":\"full\"}"); nap(300); return; }
        c.setSoTimeout(45000);
        final boolean[] live = { true };
        run(() -> { while (live[0]) { nap(15000); if (live[0]) frame(me, 9, new byte[0]); } });
        try {
            text(me, "{\"t\":\"role\",\"n\":" + n + "}");
            if (other != null) { text(me, "{\"t\":\"peer\",\"on\":true}"); text(other, "{\"t\":\"peer\",\"on\":true}"); }
            ByteArrayOutputStream msg = new ByteArrayOutputStream();
            while (true) {
                int a = in.readUnsignedByte(), l = in.readUnsignedByte(), op = a & 15, len = l & 127;
                if (len == 126) len = in.readUnsignedShort();
                else if (len == 127) break;
                if ((l & 128) == 0 || msg.size() + len > 65536) break;
                byte[] k = new byte[4], d = new byte[len];
                in.readFully(k);
                in.readFully(d);
                for (int i = 0; i < len; i++) d[i] ^= k[i & 3];
                if (op == 8) break;
                if (op == 9) { frame(me, 10, d); continue; }
                if (op == 10) continue;
                msg.write(d);
                if ((a & 128) == 0) continue;
                Peer to;
                synchronized (GATE) { to = room.p[1 - n]; }
                if (to != null) frame(to, 1, msg.toByteArray());
                msg.reset();
            }
        } catch (IOException ignored) {
        } finally {
            live[0] = false;
            Peer to;
            synchronized (GATE) { room.p[n] = null; to = room.p[1 - n]; if (to == null) rooms.remove(room); }
            if (to != null) text(to, "{\"t\":\"peer\",\"on\":false}");
        }
    }

    private static void text(Peer p, String t) { frame(p, 1, utf(t)); }

    private static void frame(Peer p, int op, byte[] d) {
        if (d.length > 65535) return;
        byte[] h = d.length < 126 ? new byte[] { (byte) (128 | op), (byte) d.length }
            : new byte[] { (byte) (128 | op), 126, (byte) (d.length >> 8), (byte) d.length };
        try {
            synchronized (p) { p.out.write(h); p.out.write(d); p.out.flush(); }
        } catch (IOException ignored) {}
    }
}
