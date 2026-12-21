using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;

// Раздаёт папку game по локальной сети, находит игры на других компах и передаёт ходы между двумя игроками.
// Наружу ничего не отправляет, читает только файлы из папки game.
public class SeaServer
{
    static string root;
    static int port;
    static readonly object gate = new object();
    static readonly List<Room> rooms = new List<Room>();
    const int FindPort = 41808; // UDP, поиск игр в сети
    static readonly string uid = Guid.NewGuid().ToString("N").Substring(0, 12);
    static readonly object scanGate = new object();
    static readonly Dictionary<string, Found> found = new Dictionary<string, Found>();
    static DateTime scanned = DateTime.MinValue;
    static readonly Dictionary<string, string> types = new Dictionary<string, string>
    {
        {".html","text/html; charset=utf-8"},{".js","text/javascript; charset=utf-8"},{".css","text/css; charset=utf-8"},
        {".mp3","audio/mpeg"},{".woff2","font/woff2"},{".txt","text/plain; charset=utf-8"}
    };

    class Room { public string Id, Name, Map, W; public bool Started; public readonly Peer[] P = new Peer[2]; }
    class Found { public string Host, Id, Name, Map, W; public DateTime Seen; }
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
        Thread a = new Thread(Answer); a.IsBackground = true; a.Start();
        return port;
    }

    // ---------- Поиск игр в сети ----------
    static string Clean(string v, int max)
    {
        StringBuilder b = new StringBuilder();
        foreach (char ch in v ?? "") if (b.Length < max && (char.IsLetterOrDigit(ch) || ch == '-' || ch == '_' || ch == ' ')) b.Append(ch);
        return b.ToString();
    }

    static List<Room> Open()
    {
        lock (gate) return rooms.FindAll(delegate(Room x) { return !x.Started && x.P[0] != null; });
    }

    // Другой комп спросил, есть ли игры: отвечаем только ему
    static void Answer()
    {
        while (true)
        {
            try
            {
                using (Socket u = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp))
                {
                    u.SetSocketOption(SocketOptionLevel.Socket, SocketOptionName.ReuseAddress, true);
                    u.Bind(new IPEndPoint(IPAddress.Any, FindPort));
                    byte[] buf = new byte[512];
                    while (true)
                    {
                        EndPoint from = new IPEndPoint(IPAddress.Any, 0);
                        int n;
                        try { n = u.ReceiveFrom(buf, ref from); } catch (SocketException) { Thread.Sleep(20); continue; }
                        string m = Encoding.UTF8.GetString(buf, 0, n);
                        if (!m.StartsWith("SEA?|") || m == "SEA?|" + uid) continue;
                        foreach (Room x in Open())
                        {
                            byte[] d = Encoding.UTF8.GetBytes("SEA!|" + uid + "|" + port + "|" + x.Id + "|" + x.Map + "|" + x.W + "|" + x.Name);
                            try { u.SendTo(d, from); } catch (SocketException) { }
                        }
                    }
                }
            }
            catch (Exception) { Thread.Sleep(2000); }
        }
    }

    static void Scan()
    {
        lock (scanGate)
        {
            if ((DateTime.UtcNow - scanned).TotalMilliseconds < 700) return;
            List<Socket> all = new List<Socket>();
            byte[] ask = Encoding.UTF8.GetBytes("SEA?|" + uid);
            try
            {
                foreach (NetworkInterface n in NetworkInterface.GetAllNetworkInterfaces())
                {
                    if (n.OperationalStatus != OperationalStatus.Up || n.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
                    foreach (UnicastIPAddressInformation a in n.GetIPProperties().UnicastAddresses)
                    {
                        if (a.Address.AddressFamily != AddressFamily.InterNetwork) continue;
                        Socket u = new Socket(AddressFamily.InterNetwork, SocketType.Dgram, ProtocolType.Udp);
                        all.Add(u);
                        try
                        {
                            u.EnableBroadcast = true;
                            u.Bind(new IPEndPoint(a.Address, 0));
                            byte[] ip = a.Address.GetAddressBytes(), mask = a.IPv4Mask.GetAddressBytes();
                            for (int i = 0; i < 4; i++) ip[i] |= (byte)~mask[i];
                            u.SendTo(ask, new IPEndPoint(IPAddress.Broadcast, FindPort));
                            u.SendTo(ask, new IPEndPoint(new IPAddress(ip), FindPort));
                        }
                        catch (SocketException) { }
                    }
                }
                byte[] buf = new byte[512];
                DateTime end = DateTime.UtcNow.AddMilliseconds(400);
                while (DateTime.UtcNow < end)
                {
                    bool any = false;
                    foreach (Socket u in all)
                    {
                        try
                        {
                            if (!u.IsBound || u.Available == 0) continue;
                            EndPoint from = new IPEndPoint(IPAddress.Any, 0);
                            int k = u.ReceiveFrom(buf, ref from);
                            any = true;
                            string[] f = Encoding.UTF8.GetString(buf, 0, k).Split('|');
                            int p;
                            if (f.Length != 7 || f[0] != "SEA!" || f[1] == uid || !int.TryParse(f[2], out p) || p < 8080 || p > 8089) continue;
                            Found z = new Found();
                            z.Host = ((IPEndPoint)from).Address + ":" + p;
                            z.Id = Clean(f[3], 16); z.Map = Clean(f[4], 12); z.W = Clean(f[5], 12); z.Name = Clean(f[6], 32); z.Seen = DateTime.UtcNow;
                            string key = Clean(f[1], 16) + z.Id;
                            if (found.Count < 50 || found.ContainsKey(key)) found[key] = z;
                        }
                        catch (SocketException) { }
                    }
                    if (!any) Thread.Sleep(15);
                }
            }
            finally { foreach (Socket u in all) u.Close(); }
            foreach (string key in new List<string>(found.Keys))
                if ((DateTime.UtcNow - found[key].Seen).TotalSeconds > 2.5) found.Remove(key);
            scanned = DateTime.UtcNow;
        }
    }

    static string Item(string host, string id, string name, string map, string w)
    {
        return "{\"host\":\"" + host + "\",\"id\":\"" + id + "\",\"name\":\"" + name + "\",\"map\":\"" + map + "\",\"w\":\"" + w + "\"}";
    }

    // Чужие компы показываем только тому, кто сидит за этим компом: остальным их сервер откажет по Origin
    static string Games(bool local)
    {
        List<string> o = new List<string>();
        foreach (Room x in Open()) o.Add(Item("", x.Id, x.Name, x.Map, x.W));
        if (local)
        {
            Scan();
            lock (scanGate) foreach (Found z in found.Values) o.Add(Item(z.Host, z.Id, z.Name, z.Map, z.W));
        }
        return "[" + string.Join(",", o.ToArray()) + "]";
    }

    static string Arg(string url, string name)
    {
        int i = url.IndexOf('?');
        if (i >= 0) foreach (string p in url.Substring(i + 1).Split('&')) if (p.StartsWith(name + "=")) return Clean(Uri.UnescapeDataString(p.Substring(name.Length + 1)), 16);
        return "";
    }

    // Своя страница или игра, запущенная на другом компе через PLAY.bat
    static bool GoodOrigin(string origin, string host)
    {
        if (origin == "http://" + host) return true;
        for (int p = 8080; p < 8090; p++) if (origin == "http://localhost:" + p || origin == "http://127.0.0.1:" + p) return true;
        return false;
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
            if (path == "/ws") { Play(s, c, h, q[1]); return; }
            if (path == "/info")
            {
                Send(s, "200 OK", "application/json", Encoding.UTF8.GetBytes("{\"game\":\"sea\",\"urls\":[\"" + string.Join("\",\"", Addresses()) + "\"]}"));
                return;
            }
            if (path == "/games")
            {
                Send(s, "200 OK", "application/json", Encoding.UTF8.GetBytes(Games(IPAddress.IsLoopback(((IPEndPoint)c.Client.RemoteEndPoint).Address))));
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

    static void Play(NetworkStream s, TcpClient c, Dictionary<string, string> h, string url)
    {
        string key, host, origin;
        // чужой сайт, открытый в браузере, подключиться не сможет
        if (!h.TryGetValue("Sec-WebSocket-Key", out key) || !h.TryGetValue("Host", out host) || !h.TryGetValue("Origin", out origin) || !GoodOrigin(origin, host))
        { Send(s, "403 Forbidden", "text/plain", new byte[0]); return; }
        string acc;
        using (SHA1 sha = SHA1.Create()) acc = Convert.ToBase64String(sha.ComputeHash(Encoding.ASCII.GetBytes(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")));
        byte[] r = Encoding.ASCII.GetBytes("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + acc + "\r\n\r\n");
        s.Write(r, 0, r.Length);
        Peer me = new Peer(); me.S = s; me.N = -1;
        Peer other = null; Room room = null;
        string join = Arg(url, "join");
        lock (gate)
        {
            if (join == "")
            {
                if (rooms.Count < 16)
                {
                    string ua; h.TryGetValue("User-Agent", out ua); ua = ua ?? "";
                    room = new Room();
                    room.Id = Guid.NewGuid().ToString("N").Substring(0, 8);
                    room.Map = Arg(url, "map"); room.W = Arg(url, "w");
                    room.Name = IPAddress.IsLoopback(((IPEndPoint)c.Client.RemoteEndPoint).Address) ? Clean(Environment.MachineName, 32)
                        : ua.Contains("Android") || ua.Contains("iPhone") ? "Телефон" : "Компьютер";
                    me.N = 0; room.P[0] = me; rooms.Add(room);
                }
            }
            else
            {
                room = rooms.Find(delegate(Room x) { return x.Id == join && !x.Started && x.P[0] != null; });
                if (room != null) { me.N = 1; room.P[1] = me; room.Started = true; other = room.P[0]; }
            }
        }
        if (me.N < 0) { Text(me, "{\"t\":\"full\"}"); Thread.Sleep(300); return; }
        Console.WriteLine(me.N == 0 ? "  Игра создана" : "  Второй игрок вошёл");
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
                Peer to; lock (gate) to = room.P[1 - me.N];
                if (to != null) Frame(to, 1, acc2);
                acc2 = new byte[0];
            }
        }
        catch (Exception) { }
        finally
        {
            ping.Dispose();
            Peer to; lock (gate) { room.P[me.N] = null; to = room.P[1 - me.N]; if (to == null) rooms.Remove(room); }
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
