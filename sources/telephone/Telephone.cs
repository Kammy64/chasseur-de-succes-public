// Chasseur de Succès, version publique : suivre ses guides sur son téléphone (même Wi-Fi).
// Lancé caché par serveur.ps1 quand « telephone.txt » existe (clé du QR code). Écoute le réseau local sur 8790-8799,
// sert telephone.html et relaie quelques /api vers le serveur du PC (qui n'écoute que ce PC), avec son jeton.
// Seuls les appareils du réseau local qui ont la clé (dans l'adresse du QR code) passent. S'arrête avec le serveur.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Threading;

static class Telephone {
    static string Root, Token, Key;
    static int MainPort, ServerPid;
    static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);
    static byte[] Icon;

    static int Main(string[] args) {
        int serverPid = 0;
        for (int i = 0; i + 1 < args.Length; i += 2) {
            switch (args[i]) {
                case "--root": Root = args[i + 1]; break;
                case "--port": MainPort = int.Parse(args[i + 1]); break;
                case "--token": Token = args[i + 1]; break;
                case "--pid": ServerPid = serverPid = int.Parse(args[i + 1]); break;
            }
        }
        if (Root == null || Token == null || MainPort == 0) return 2;
        Key = ReadKey();
        if (Key == null) return 0;

        // one helper per install: a new server's helper waits for the old one to go
        var mutex = new Mutex(false, @"Local\ChasseurTelephone-" + ((uint)Root.ToLowerInvariant().GetHashCode()).ToString("x"));
        try { if (!mutex.WaitOne(8000)) return 0; } catch (AbandonedMutexException) { }

        TcpListener listener = null; int port = 0;
        for (int p = 8790; p <= 8799 && listener == null; p++) {
            try { var l = new TcpListener(IPAddress.Any, p); l.Start(); listener = l; port = p; } catch { }
        }
        if (listener == null) { WriteState(0, "ports 8790 à 8799 occupés"); return 1; }
        WriteState(port, null);

        // stops with the server, or when the phone is turned off in the app (telephone.txt removed)
        new Thread(() => {
            while (true) {
                Thread.Sleep(3000);
                bool alive = true;
                try { if (serverPid > 0) alive = !Process.GetProcessById(serverPid).HasExited; } catch { alive = false; }
                if (!alive || ReadKey() != Key) { try { File.Delete(StateFile()); } catch { } Environment.Exit(0); }
            }
        }) { IsBackground = true }.Start();

        // a phone or two at a time: connections beyond 16 are closed at once instead of piling up threads
        var slots = new SemaphoreSlim(16);
        while (true) {
            TcpClient c;
            try { c = listener.AcceptTcpClient(); } catch { continue; }
            if (!slots.Wait(0)) { try { c.Close(); } catch { } continue; }
            ThreadPool.QueueUserWorkItem(_ => { try { Serve(c); } catch { } finally { try { c.Close(); } catch { } slots.Release(); } });
        }
    }

    static string ReadKey() {
        try {
            var k = File.ReadAllText(Path.Combine(Root, "telephone.txt")).Trim();
            return System.Text.RegularExpressions.Regex.IsMatch(k, "^[0-9a-f]{16,64}$") ? k : null;
        } catch { return null; }
    }
    static string StateFile() { return Path.Combine(Root, "demandes", "telephone-etat.json"); }
    static void WriteState(int port, string error) {
        var ips = LocalIPs().Select(x => "\"" + x + "\"");
        var json = "{\"port\":" + port + ",\"pid\":" + Process.GetCurrentProcess().Id + ",\"serveur\":" + ServerPid + ",\"ips\":[" + string.Join(",", ips) + "]"
            + (error != null ? ",\"erreur\":\"" + error + "\"" : "") + "}";
        Directory.CreateDirectory(Path.Combine(Root, "demandes"));
        File.WriteAllText(StateFile(), json, Utf8);
    }
    // this PC's addresses on the home network (the one with a gateway first: Wi-Fi / Ethernet, not VPN or VM adapters)
    static List<string> LocalIPs() {
        var withGw = new List<string>(); var other = new List<string>();
        foreach (var ni in NetworkInterface.GetAllNetworkInterfaces()) {
            if (ni.OperationalStatus != OperationalStatus.Up || ni.NetworkInterfaceType == NetworkInterfaceType.Loopback) continue;
            var props = ni.GetIPProperties();
            bool gw = props.GatewayAddresses.Any(g => g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any));
            string d = (ni.Description + " " + ni.Name).ToLowerInvariant();
            bool virt = d.Contains("virtual") || d.Contains("vmware") || d.Contains("hyper-v") || d.Contains("vpn") || d.Contains("tap-") || d.Contains("wsl") || d.Contains("vethernet");
            foreach (var a in props.UnicastAddresses) {
                if (a.Address.AddressFamily != AddressFamily.InterNetwork || !IsPrivate(a.Address)) continue;
                var s = a.Address.ToString();
                if (s.StartsWith("169.254.")) continue;
                (gw && !virt ? withGw : other).Add(s);
            }
        }
        return withGw.Concat(other).Distinct().ToList();
    }
    static bool IsPrivate(IPAddress ip) {
        if (ip.IsIPv4MappedToIPv6) ip = ip.MapToIPv4();
        if (IPAddress.IsLoopback(ip)) return true;
        if (ip.AddressFamily == AddressFamily.InterNetworkV6) return ip.IsIPv6LinkLocal || ip.IsIPv6SiteLocal || (ip.GetAddressBytes()[0] & 0xfe) == 0xfc;
        var b = ip.GetAddressBytes();
        return b[0] == 10 || (b[0] == 172 && b[1] >= 16 && b[1] <= 31) || (b[0] == 192 && b[1] == 168) || (b[0] == 169 && b[1] == 254);
    }

    // ---------- HTTP ----------
    static void Serve(TcpClient c) {
        c.ReceiveTimeout = 15000; c.SendTimeout = 30000;
        var ns = c.GetStream();
        if (!IsPrivate(((IPEndPoint)c.Client.RemoteEndPoint).Address)) { Reply(ns, 403, "text/plain; charset=utf-8", Utf8.GetBytes("interdit")); return; }

        // request line + headers, within 10 s: a client sending one byte at a time must not hold a slot for ever
        var head = new MemoryStream(); int state = 0;
        var clock = Stopwatch.StartNew();
        while (state < 4) {
            int b = ns.ReadByte(); if (b < 0) return;
            head.WriteByte((byte)b);
            if (head.Length > 16384 || clock.ElapsedMilliseconds > 10000) return;
            state = (b == '\r' && (state == 0 || state == 2)) ? state + 1 : (b == '\n' && (state == 1 || state == 3)) ? state + 1 : 0;
        }
        var lines = Encoding.ASCII.GetString(head.ToArray()).Split(new[] { "\r\n" }, StringSplitOptions.None);
        var first = lines[0].Split(' ');
        if (first.Length < 2) return;
        string method = first[0], target = first[1];
        int len = 0; string ctype = "application/json";
        foreach (var l in lines.Skip(1)) {
            int i = l.IndexOf(':'); if (i < 0) continue;
            var n = l.Substring(0, i).Trim().ToLowerInvariant(); var v = l.Substring(i + 1).Trim();
            if (n == "content-length") int.TryParse(v, out len);
            if (n == "content-type") ctype = v;
        }
        string path = target, query = "";
        int q = target.IndexOf('?'); if (q >= 0) { path = target.Substring(0, q); query = target.Substring(q); }
        var prefix = "/t/" + Key + "/";
        if (path == "/t/" + Key) { Redirect(ns, prefix); return; }
        if (!path.StartsWith(prefix, StringComparison.Ordinal)) {
            Reply(ns, 403, "text/html; charset=utf-8", Utf8.GetBytes("<!doctype html><meta charset=utf-8><meta name=viewport content=\"width=device-width\"><body style=\"font:16px system-ui;padding:24px;background:#10151c;color:#e7ecf2\"><h2>Chasseur de Succès</h2><p>Ce lien n'est plus valable. Sur le PC, ouvre Chasseur de Succès &gt; « 📱 Sur mon téléphone » et rescanne le QR code.</p>"));
            return;
        }
        // the body is read only once the key is checked: a device without it can't make this program
        // set aside up to 20 MB per connection
        if (len < 0 || len > 20000000) return;
        var body = new byte[len]; int got = 0;
        while (got < len) { int r = ns.Read(body, got, len - got); if (r <= 0) return; got += r; }

        var rest = path.Substring(prefix.Length);
        if (rest == "" || rest == "index.html") { File2(ns, Path.Combine(Root, "telephone.html"), "text/html; charset=utf-8"); return; }
        if (rest == "manifest.json") {
            var m = "{\"name\":\"Chasseur de Succès\",\"short_name\":\"Succès\",\"start_url\":\"" + prefix + "\",\"scope\":\"" + prefix + "\",\"display\":\"standalone\",\"background_color\":\"#10151c\",\"theme_color\":\"#10151c\",\"icons\":[{\"src\":\"icone.png\",\"sizes\":\"192x192\",\"type\":\"image/png\"}]}";
            Reply(ns, 200, "application/manifest+json", Utf8.GetBytes(m)); return;
        }
        if (rest == "icone.png") { Reply(ns, 200, "image/png", GetIcon(), "max-age=86400"); return; }
        // the phone may read the guides list, a guide (and save its ticks), pictures
        var api = rest.StartsWith("api/") ? rest.Substring(4) : null;
        if (api == "guides" || api == "guide" || api == "img" || api == "ping" || api == "categories") {
            if (method != "GET" && !(method == "POST" && api == "guide")) { Reply(ns, 405, "text/plain", Utf8.GetBytes("non")); return; }
            Proxy(ns, method, "/api/" + api + query, body, ctype); return;
        }
        Reply(ns, 404, "text/plain; charset=utf-8", Utf8.GetBytes("introuvable"));
    }

    static void Proxy(NetworkStream ns, string method, string pathAndQuery, byte[] body, string ctype) {
        try {
            var req = (HttpWebRequest)WebRequest.Create("http://localhost:" + MainPort + pathAndQuery);
            req.Method = method; req.Headers["X-Token"] = Token; req.Timeout = 60000; req.Proxy = null;
            if (method == "POST") { req.ContentType = ctype; req.ContentLength = body.Length; using (var s = req.GetRequestStream()) s.Write(body, 0, body.Length); }
            HttpWebResponse res;
            try { res = (HttpWebResponse)req.GetResponse(); } catch (WebException e) { if (e.Response == null) throw; res = (HttpWebResponse)e.Response; }
            using (res) {
                var ms = new MemoryStream(); res.GetResponseStream().CopyTo(ms);
                Reply(ns, (int)res.StatusCode, res.ContentType ?? "application/octet-stream", ms.ToArray(), res.Headers["Cache-Control"] ?? "no-store");
            }
        } catch {
            Reply(ns, 502, "text/plain; charset=utf-8", Utf8.GetBytes("Le Chasseur de Succès du PC ne répond pas."));
        }
    }
    static void File2(NetworkStream ns, string f, string type) {
        if (!File.Exists(f)) { Reply(ns, 404, "text/plain", Utf8.GetBytes("fichier manquant")); return; }
        Reply(ns, 200, type, File.ReadAllBytes(f));
    }
    static byte[] GetIcon() {
        if (Icon != null) return Icon;
        try {
            using (var src = LargestIconImage(Path.Combine(Root, "chasseur.ico")))
            using (var bmp = new Bitmap(192, 192))
            using (var g = Graphics.FromImage(bmp)) {
                g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                g.Clear(Color.FromArgb(16, 21, 28));
                g.DrawImage(src, 16, 16, 160, 160);
                var ms = new MemoryStream(); bmp.Save(ms, ImageFormat.Png); Icon = ms.ToArray();
            }
        } catch { Icon = new byte[0]; }
        return Icon;
    }
    // chasseur.ico holds PNG pictures (System.Drawing can't turn those into bitmaps): the biggest one, read as is
    static Image LargestIconImage(string f) {
        var b = File.ReadAllBytes(f);
        int n = BitConverter.ToUInt16(b, 4), best = -1, bestW = 0;
        for (int i = 0; i < n; i++) { int w = b[6 + 16 * i]; if (w == 0) w = 256; if (w > bestW) { bestW = w; best = i; } }
        int size = (int)BitConverter.ToUInt32(b, 6 + 16 * best + 8), off = (int)BitConverter.ToUInt32(b, 6 + 16 * best + 12);
        if (b[off] == 0x89 && b[off + 1] == 0x50) return Image.FromStream(new MemoryStream(b, off, size));
        using (var ico = new System.Drawing.Icon(f, bestW, bestW)) return ico.ToBitmap();
    }
    static void Redirect(NetworkStream ns, string to) {
        var h = "HTTP/1.1 302 Found\r\nLocation: " + to + "\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
        var b = Encoding.ASCII.GetBytes(h); ns.Write(b, 0, b.Length);
    }
    static void Reply(NetworkStream ns, int code, string type, byte[] body, string cache = "no-store") {
        var h = "HTTP/1.1 " + code + " " + (code == 200 ? "OK" : "Erreur") + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.Length
            + "\r\nCache-Control: " + cache + "\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n";
        var hb = Encoding.ASCII.GetBytes(h);
        ns.Write(hb, 0, hb.Length); ns.Write(body, 0, body.Length); ns.Flush();
    }
}
