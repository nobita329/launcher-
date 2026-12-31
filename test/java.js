/* The "Java" of the tests: it writes down how it was called and ends the way the name of the instance says. A shell script on
   Linux. Windows starts no scripts as programs, so there it is a tiny program, made with the compiler that is part of Windows. */
import { execFileSync } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const windows = process.platform === 'win32'
const SCRIPT = `#!/bin/sh
if [ "$1" = "-version" ]; then case "$0" in *java8*) echo 'java version "1.8.0_51"' >&2;; *) echo 'openjdk version "25.0.5"' >&2;; esac; exit 0; fi
for x in "$@"; do echo "$x"; done > "$PWD/called.txt"
case " $* " in *" --username "*) ;; *" nogui "*|*" --port "*|*" --installServer "*) exec "${process.execPath}" "${fileURLToPath(new URL('server-play.mjs', import.meta.url))}" "$@";; esac
echo "started"
case "$PWD" in *crash*) echo "a line of the game"; exit 1;; *little*) echo "Error: Could not reserve enough space for object heap"; exit 1;; *long*) exec sleep 30;; esac
exit 0
`
/* The server of server-play.mjs once more */
const SERVER = `
    static void Say(string text, string level = "INFO") { lock (typeof(Java)) { Console.WriteLine("[12:00:00] [Server thread/" + level + "]: " + text); Console.Out.Flush(); } }
    static string Read(string path) { return File.Exists(path) ? File.ReadAllText(path) : ""; }
    static string Of(string all, string key) { return Regex.Match(all, "^" + key + "=([^\\r\\n]*)", RegexOptions.Multiline).Groups[1].Value; }
    static int Serve(string[] a) {
        Console.OutputEncoding = new UTF8Encoding(false);
        if (Array.IndexOf(a, "--installServer") >= 0) { string way = Read(a[1]).Substring(5); if (way.StartsWith("fail")) { Console.WriteLine("No connection to the maven"); return 1; } Directory.CreateDirectory(Path.GetDirectoryName(way)); File.WriteAllText(way, "-jar x"); return 0; }
        int proxy = Array.IndexOf(a, "--port"); string all = Read("server.properties"), level = Of(all, "level-name");
        if (proxy < 0 && !Read("eula.txt").Contains("eula=true")) { Say("You need to agree to the EULA in order to run the server. Go to eula.txt for more info."); return 0; }
        if (Of(all, "motd") == "memory") { Console.WriteLine("java.lang.OutOfMemoryError: Java heap space"); return 1; }
        if (level != "" && !File.Exists(level + "/level.dat")) { Directory.CreateDirectory(level); File.WriteAllText(level + "/level.dat", "x"); }
        var door = new TcpListener(IPAddress.Any, int.Parse(proxy < 0 ? Of(all, "server-port") : a[proxy + 1]));
        try { door.Start(); } catch { Say("**** FAILED TO BIND TO PORT!", "WARN"); return 1; }
        byte[] text = Encoding.UTF8.GetBytes("{\\"version\\":{\\"name\\":\\"26.4.1\\",\\"protocol\\":1},\\"players\\":{\\"max\\":20,\\"online\\":0},\\"description\\":\\"x\\"}"), packet = new byte[text.Length + 3];
        packet[0] = (byte)(text.Length + 2); packet[1] = 0; packet[2] = (byte)text.Length; Array.Copy(text, 0, packet, 3, text.Length);
        new Thread(() => { while (true) try { using (var line = door.AcceptTcpClient()) { var s = line.GetStream(); s.Read(new byte[512], 0, 512); s.Write(packet, 0, packet.Length); s.Flush(); Thread.Sleep(20); } } catch { } }) { IsBackground = true }.Start();
        Say("Gr\\u00fc\\u00dfe \\u0928\\u092e\\u0938\\u094d\\u0924\\u0947"); Say("Done (1.234s)! For help, type \\"help\\"");
        bool deaf = false; string l;
        while ((l = Console.In.ReadLine()) != null) {
            string[] w = l.Split(' '); string name = w.Length > 1 ? w[1] : "";
            if (w[0] == "stop" || w[0] == "shutdown") { if (!deaf) { Say("Stopping server"); return 0; } }
            else if (w[0] == "hang") deaf = true;
            else if (w[0] == "crash") { Say("Encountered an unexpected exception", "ERROR"); return 1; }
            else if (w[0] == "save-all") Say("Saved the game");
            else if (w[0] == "join") { Say("UUID of player " + name + " is 11111111-2222-3333-4444-555555555555"); Say(name + " joined the game"); }
            else if (w[0] == "leave") Say(name + " left the game");
            else if (w[0] == "tick") { Say("The game is running normally"); Say("Average time per tick: 4.0ms (Target: 50.0ms)"); }
            else if (w[0] == "tps") Say("TPS from last 1m, 5m, 15m: *20.0, 19.5, 18.25");
            else if (w[0] == "mspt") { Say("Server tick times (avg/min/max) from last 5s, 10s, 1m:"); Say("\\u25f4 61.5/40.0/210.0, 58.0/38.5/220.0, 55.1/30.2/300.4"); }
            else if (w[0] == "spark") { if (Of(all, "motd") == "no spark") Say("Unknown command. Type \\"/help\\" for help."); else { Say("[\\u26a1] Profiler is now running!"); Thread.Sleep(60); Say("https://spark.lucko.me/AbCdEf1234"); } }
            else if (w[0] == "op") { File.WriteAllText("ops.json", "[{\\"uuid\\":\\"1\\",\\"name\\":\\"" + name + "\\",\\"level\\":4}]"); Say("Made " + name + " a server operator"); }
            else Say("heard " + l);
        }
        return 0;
    }`
const SOURCE = `using System; using System.IO; using System.Net; using System.Net.Sockets; using System.Text; using System.Text.RegularExpressions; using System.Threading;
class Java {${SERVER}
  static int Main(string[] a) {
    if (a.Length > 0 && a[0] == "-version") { Console.Error.WriteLine(System.Reflection.Assembly.GetExecutingAssembly().Location.Contains("java8") ? "java version \\"1.8.0_51\\"" : "openjdk version \\"25.0.5\\""); return 0; }
    string at = Directory.GetCurrentDirectory();
    File.WriteAllText(Path.Combine(at, "called.txt"), string.Join("\\n", a) + "\\n");
    if (Array.IndexOf(a, "--username") < 0 && (Array.IndexOf(a, "nogui") >= 0 || Array.IndexOf(a, "--port") >= 0 || Array.IndexOf(a, "--installServer") >= 0)) return Serve(a);
    Console.WriteLine("started");
    if (at.Contains("crash")) { Console.WriteLine("a line of the game"); return 1; }
    if (at.Contains("little")) { Console.WriteLine("Error: Could not reserve enough space for object heap"); return 1; }
    if (at.Contains("long")) Thread.Sleep(30000);
    return 0;
} }`
const program = () => {
    const path = join(tmpdir(), `launcher-test-java-${createHash('sha1').update(SOURCE).digest('hex').slice(0, 12)}.exe`)
    if (!existsSync(path)) {
        const draft = `${path}.${randomBytes(4).toString('hex')}`
        writeFileSync(`${draft}.cs`, SOURCE)
        execFileSync(join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), ['/nologo', '/target:exe', `/out:${draft}.exe`, `${draft}.cs`], { windowsHide: true })
        // several test files may do this at the same time
        try { renameSync(`${draft}.exe`, path) } catch (error) { if (!existsSync(path)) throw error }
    }
    return readFileSync(path)
}
export const java = windows ? program() : Buffer.from(SCRIPT)
export const sys = windows ? { os: 'windows', arch: 'x86_64', version: '10.0.26100' } : { os: 'linux', arch: 'x86_64', version: '6.1' }
/* A program that exists and is no Java */
export const other = windows ? join(process.env.SystemRoot, 'System32', 'whoami.exe') : '/bin/ls'
export const ending = windows ? '.exe' : ''
