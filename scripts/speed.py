#!/usr/bin/env python3
"""Times a t3tui in a real pseudo-terminal, against the stand-in server of scripts/demo.mjs:
  python3 scripts/speed.py <t3tui> [<result.json>]
The website's numbers are from here. The server is on the same computer, so none of this is a network's."""
import fcntl, json, os, platform, pty, re, select, signal, statistics, struct, subprocess, sys, tempfile, termios, time

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = 4793
LINK = f"http://127.0.0.1:{PORT}/pair#token=GOODCODE"
STARTS = 40
KEYS = b"why does the count stay the same when a note is deleted" * 2
program = os.path.abspath(sys.argv[1])
home = tempfile.mkdtemp(prefix="t3tui-speed-")
env = {**os.environ, "T3TUI_HOME": home, "COLORTERM": "truecolor", "TERM": "xterm-256color", "LANG": "C.UTF-8"}


class Terminal:
    def __init__(self, *args):
        self.began = time.perf_counter()
        self.pid, self.fd = pty.fork()
        if self.pid == 0:
            fcntl.ioctl(0, termios.TIOCSWINSZ, struct.pack("HHHH", 45, 160, 0, 0))
            os.execve(program, [program, *args], env)

    def read(self, wait):
        """What it wrote, with the questions answered that a terminal answers."""
        if not select.select([self.fd], [], [], wait)[0]:
            return b""
        said = os.read(self.fd, 1 << 16)
        if b"\x1b[c" in said:
            os.write(self.fd, b"\x1b[?62;22c")
        if b"\x1b]11;?" in said:
            os.write(self.fd, b"\x1b]11;rgb:0000/0000/0000\x1b\\")
        return said

    def until(self, text, limit=5):
        """How many ms after its start the screen had this."""
        said = b""
        while time.perf_counter() - self.began < limit:
            said += self.read(0.0005)
            if text in said:
                return (time.perf_counter() - self.began) * 1000
        raise SystemExit(f"{text!r} never came: {said[:300]!r}")

    def quiet(self, seconds):
        end = time.perf_counter() + seconds
        while time.perf_counter() < end:
            self.read(0.01)

    def worked(self):
        """The ms of a processor that it has used."""
        with open(f"/proc/{self.pid}/stat") as file:
            fields = file.read().rsplit(")", 1)[1].split()
        return (int(fields[11]) + int(fields[12])) * 1000 / os.sysconf("SC_CLK_TCK")

    def memory(self):
        with open(f"/proc/{self.pid}/status") as file:
            return int(re.search(r"VmRSS:\s+(\d+)", file.read()).group(1)) / 1024

    def end(self):
        os.kill(self.pid, signal.SIGKILL)
        os.waitpid(self.pid, 0)
        os.close(self.fd)


def middle(values):
    values = sorted(values)
    return {"median": round(statistics.median(values), 2), "p95": round(values[int(len(values) * 0.95)], 2), "runs": len(values)}


server = subprocess.Popen(["node", os.path.join(HERE, "demo.mjs"), str(PORT)], stdout=subprocess.PIPE)
try:
    server.stdout.readline()
    first = Terminal(LINK)
    first.until(b"A tour of everything")
    first.quiet(0.5)
    first.end()

    frame, ready = [], []
    for _ in range(STARTS):
        one = Terminal()
        # Clearing the screen is how its first whole frame begins, and this is how a frame ends.
        frame.append(one.until(b"\x1b[?2026l"))
        ready.append(one.until(b"A tour of everything"))
        one.end()

    # A thread that has ended its turn, so that nothing on the screen moves but what is typed.
    one = Terminal()
    one.until(b"A tour of everything")
    one.quiet(0.5)
    os.write(one.fd, b"\x1b\x1b[B" * 3)
    one.quiet(1)
    keys = []
    for key in KEYS:
        while one.read(0.02):
            pass
        began = time.perf_counter()
        os.write(one.fd, bytes([key]))
        if one.read(1):
            keys.append((time.perf_counter() - began) * 1000)
    one.quiet(1)
    before = one.worked()
    one.quiet(10)
    idle = one.worked() - before
    memory = one.memory()
    one.end()
finally:
    server.terminate()

said = subprocess.run([program, "--version"], capture_output=True, text=True, env=env).stdout.strip()
with open("/proc/cpuinfo") as file:
    processor = re.search(r"model name\s*: (.*)", file.read()).group(1)
result = {
    "version": re.search(r"[\d.]+", said).group(0), "processor": processor, "system": f"{platform.system()} {platform.machine()}",
    "frame": middle(frame), "ready": middle(ready), "key": middle(keys),
    "memoryMB": round(memory, 1), "idleMsPer10s": round(idle, 1), "programMB": round(os.path.getsize(program) / 1e6, 1),
}
print(json.dumps(result, indent=2))
if len(sys.argv) > 2:
    with open(sys.argv[2], "w") as file:
        file.write(json.dumps(result, indent=2) + "\n")
