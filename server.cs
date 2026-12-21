using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

// Раздаёт папку game по локальной сети и передаёт ходы между двумя игроками.
// Наружу ничего не отправляет, читает только файлы из папки game.
public class SeaServer
{
    static string root;
    static int port;
    static readonly object gate = new object();
    static readonly Peer[] slots = new Peer[2];
    static readonly Dictionary<string, string> types = new Dictionary<string, string>
    {
        {".html","text/html; charset=utf-8"},{".js","text/javascript; charset=utf-8"},{".css","text/css; charset=utf-8"},
        {".mp3","audio/mpeg"},{".woff2","font/woff2"},{".txt","text/plain; charset=utf-8"}
    };

    class Peer { public NetworkStream S; public int N; public readonly object L = new object(); }

    public static int Start(string folder, int first)
    {
        root = Path.GetFullPath(folder).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar;
        TcpListener l = null;
        for (port = first; port < first + 10; port++)
        {
            try { l = new TcpListener(IPAddress.Any, port); l.Start(); break; }
            catch (SocketException) { l = null; }
        }
        if (l == null) return 0;
        Thread t = new Thread(delegate()
        {
            while (true)
            {
                try
                {
                    TcpClient c = l.AcceptTcpClient();
                    Thread w = new Thread(delegate() { Handle(c); });
                    w.IsBackground = true; w.Start();
                }
                catch (Exception) { Thread.Sleep(50); }
            }
        });
        t.IsBackground = true; t.Start();
        return port;
    }

    public static string[] Addresses()
    {
        List<string> good = new List<string>(), rest = new List<string>();
        foreach (NetworkInterface n in NetworkInterface.GetAllNetworkInterfaces())
        {
            if (n.OperationalStatus != OperationalStatus.Up || n.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
            IPInterfaceProperties p = n.GetIPProperties();
            bool gw = false;
            foreach (GatewayIPAddressInformation g in p.GatewayAddresses)
                if (g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any)) gw = true;
            foreach (UnicastIPAddressInformation u in p.UnicastAddresses)
            {
                if (u.Address.AddressFamily != AddressFamily.InterNetwork) continue;
                string a = u.Address.ToString();
                if (a.StartsWith("169.254.") || a.StartsWith("127.")) continue;
                (gw ? good : rest).Add("http://" + a + ":" + port);
            }
        }
        if (good.Count == 0) return rest.ToArray();
        return good.ToArray();
    }

    static void Handle(TcpClient c)
    {
        try
        {
            c.NoDelay = true; c.ReceiveTimeout = 10000; c.SendTimeout = 10000;
            NetworkStream s = c.GetStream();
            StringBuilder b = new StringBuilder();
            int x;
            while (b.Length < 16384 && (x = s.ReadByte()) >= 0)
            {
                b.Append((char)x);
                if (x == 10 && b.Length > 3 && b[b.Length - 2] == '\r' && b[b.Length - 3] == '\n') break;
            }
            string[] lines = b.ToString().Split(new[] { "\r\n" }, StringSplitOptions.None);
            string[] q = lines[0].Split(' ');
            if (q.Length < 3 || q[0] != "GET") { Send(s, "405 Method Not Allowed", "text/plain", new byte[0]); return; }
            Dictionary<string, string> h = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 1; i < lines.Length; i++) { int k = lines[i].IndexOf(':'); if (k > 0) h[lines[i].Substring(0, k).Trim()] = lines[i].Substring(k + 1).Trim(); }
            string path = Uri.UnescapeDataString(q[1].Split('?')[0]);
            if (path == "/ws") { Socket(s, c, h); return; }
            if (path == "/info")
            {
                Send(s, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"game\":\"sea\",\"urls\":[\"" + string.Join("\",\"", Addresses()) + "\"]}"));
                return;
            }
            if (path == "/") path = "/index.html";
            string full = Path.GetFullPath(Path.Combine(root, path.TrimStart('/', '\\').Replace('/', Path.DirectorySeparatorChar)));
            string type;
            if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase) || !types.TryGetValue(Path.GetExtension(full).ToLowerInvariant(), out type) || !File.Exists(full))
            { Send(s, "404 Not Found", "text/plain", Encoding.UTF8.GetBytes("404")); return; }
            Send(s, "200 OK", type, File.ReadAllBytes(full));
        }
        catch (Exception) { }
        finally { try { c.Close(); } catch (Exception) { } }
    }

    static void Send(NetworkStream s, string code, string type, byte[] body)
    {
        byte[] head = Encoding.ASCII.GetBytes("HTTP/1.1 " + code + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.Length +
            "\r\nCache-Control: no-cache\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n");
        s.Write(head, 0, head.Length); s.Write(body, 0, body.Length); s.Flush();
    }

    static void Socket(NetworkStream s, TcpClient c, Dictionary<string, string> h)
    {
        string key, host, origin;
        // чужой сайт, открытый в браузере, подключиться не сможет
        if (!h.TryGetValue("Sec-WebSocket-Key", out key) || !h.TryGetValue("Host", out host) || !h.TryGetValue("Origin", out origin) || origin != "http://" + host)
        { Send(s, "403 Forbidden", "text/plain", new byte[0]); return; }
        string acc;
        using (SHA1 sha = SHA1.Create()) acc = Convert.ToBase64String(sha.ComputeHash(Encoding.ASCII.GetBytes(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")));
        byte[] r = Encoding.ASCII.GetBytes("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + acc + "\r\n\r\n");
        s.Write(r, 0, r.Length);
        Peer me = new Peer(); me.S = s; me.N = -1;
        Peer other = null;
        lock (gate) { for (int i = 0; i < 2; i++) if (slots[i] == null) { me.N = i; slots[i] = me; other = slots[1 - i]; break; } }
        if (me.N < 0) { Text(me, "{\"t\":\"full\"}"); Thread.Sleep(300); return; }
        Console.WriteLine("  Игрок " + (me.N + 1) + " подключился");
        c.ReceiveTimeout = 45000;
        Timer ping = new Timer(delegate(object o) { Frame(me, 9, new byte[0]); }, null, 15000, 15000);
        try
        {
            Text(me, "{\"t\":\"role\",\"n\":" + me.N + "}");
            if (other != null) { Text(me, "{\"t\":\"peer\",\"on\":true}"); Text(other, "{\"t\":\"peer\",\"on\":true}"); }
            byte[] acc2 = new byte[0];
            while (true)
            {
                int a = Byte(s), l = Byte(s); int op = a & 15; bool mask = (l & 128) != 0; long n = l & 127;
                if (n == 126) n = (Byte(s) << 8) | Byte(s);
                else if (n == 127) break;
                if (!mask || acc2.Length + n > 65536) break;
                byte[] k = Read(s, 4), d = Read(s, (int)n);
                for (int i = 0; i < d.Length; i++) d[i] ^= k[i & 3];
                if (op == 8) break;
                if (op == 9) { Frame(me, 10, d); continue; }
                if (op == 10) continue;
                byte[] j = new byte[acc2.Length + d.Length]; acc2.CopyTo(j, 0); d.CopyTo(j, acc2.Length); acc2 = j;
                if ((a & 128) == 0) continue;
                Peer to; lock (gate) to = slots[1 - me.N];
                if (to != null) Frame(to, 1, acc2);
                acc2 = new byte[0];
            }
        }
        catch (Exception) { }
        finally
        {
            ping.Dispose();
            Peer to; lock (gate) { slots[me.N] = null; to = slots[1 - me.N]; }
            if (to != null) Text(to, "{\"t\":\"peer\",\"on\":false}");
            Console.WriteLine("  Игрок " + (me.N + 1) + " вышел");
        }
    }

    static int Byte(NetworkStream s) { int x = s.ReadByte(); if (x < 0) throw new IOException(); return x; }
    static byte[] Read(NetworkStream s, int n) { byte[] b = new byte[n]; int p = 0; while (p < n) { int k = s.Read(b, p, n - p); if (k <= 0) throw new IOException(); p += k; } return b; }
    static void Text(Peer p, string t) { Frame(p, 1, Encoding.UTF8.GetBytes(t)); }
    static void Frame(Peer p, int op, byte[] d)
    {
        try
        {
            byte[] h = d.Length < 126 ? new[] { (byte)(128 | op), (byte)d.Length } : d.Length < 65536 ? new[] { (byte)(128 | op), (byte)126, (byte)(d.Length >> 8), (byte)d.Length } : null;
            if (h == null) return;
            lock (p.L) { p.S.Write(h, 0, h.Length); p.S.Write(d, 0, d.Length); p.S.Flush(); }
        }
        catch (Exception) { }
    }
}
