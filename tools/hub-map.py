# Draws the picture on the Guide (how-the-hub-works.png). See notes/pages.md.
# Run it in an empty folder: it writes index.html there. Render that at 1700 x 2150, scale 2, in headless Chrome.
import html
W, H = 1700, 2150
BW, BH = 220, 176
X = [60 + 270 * i for i in range(6)]
Y = {0: 250, 1: 510, 2: 750, 3: 990, 4: 1230, 5: 1550, 6: 1800}
# Quiet tints that sit on the brand's paper (notes/pages.md). The wall is the brand's oxblood.
COL = {'people': '#DDD8CE', 'hub': '#E8D3D2', 'claude': '#D5D9E8', 'guard': '#D2E1D6', 'client': '#EBD5BC', 'tool': '#FFFFFF', 'todo': '#EFDE9E'}
out = []
def box(c, r, kind, title, lines, tag=None):
    x, y = X[c], Y[r]
    out.append('<rect x="%d" y="%d" width="%d" height="%d" rx="9" fill="%s" stroke="rgba(0,0,0,.%s)"/>' % (x, y, BW, BH, COL[kind], '45' if kind == 'tool' else '12'))
    area = BH - (34 if tag else 0)
    n = 1 + len(lines); top = y + area / 2 - (n * 19) / 2 + 13
    out.append('<text x="%d" y="%.1f" text-anchor="middle" class="bt">%s</text>' % (x + BW / 2, top, html.escape(title)))
    for i, l in enumerate(lines):
        out.append('<text x="%d" y="%.1f" text-anchor="middle" class="bd">%s</text>' % (x + BW / 2, top + 19 * (i + 1), html.escape(l)))
    if tag:
        out.append('<rect x="%d" y="%d" width="%d" height="24" rx="12" fill="rgba(255,255,255,.62)"/>' % (x + 10, y + BH - 34, BW - 20))
        out.append('<text x="%d" y="%d" text-anchor="middle" class="tg">%s</text>' % (x + BW / 2, y + BH - 17, html.escape(tag)))
def arrow(d, dashed=False, both=False):
    out.append('<path d="%s" fill="none" stroke="#17191C" stroke-width="2.2"%s marker-end="url(#a)"%s/>' % (d, ' stroke-dasharray="8 7"' if dashed else '', ' marker-start="url(#b)"' if both else ''))
def label(x, y, t):
    w = len(t) * 6.6 + 14
    out.append('<rect x="%.1f" y="%d" width="%.1f" height="20" fill="#F7F4EE"/><text x="%d" y="%d" text-anchor="middle" class="al">%s</text>' % (x - w / 2, y - 14, w, x, y, html.escape(t)))
def h(c1, r, dashed=False):
    y = Y[r] + BH / 2; arrow('M%d %d L%d %d' % (X[c1] + BW + 4, y, X[c1 + 1] - 8, y), dashed)
def v(c, r1, r2, dashed=False, both=False):
    x = X[c] + BW / 2
    if r2 > r1: arrow('M%d %d L%d %d' % (x, Y[r1] + BH + 4, x, Y[r2] - 8), dashed, both)
    else: arrow('M%d %d L%d %d' % (x, Y[r1] - 4, x, Y[r2] + BH + 8), dashed, both)
def mid(r1, r2): return (Y[min(r1, r2)] + BH + Y[max(r1, r2)]) // 2 + 5

box(0, 0, 'todo', '1. A paid Claude plan', ['Pro or higher. The free', 'plan does not include', 'Claude Code'], 'claude.ai')
box(1, 0, 'todo', '2. A GitHub account', ['It is free. Then send', 'Mike your GitHub', 'username'], 'github.com/signup')
box(2, 0, 'todo', "3. Accept Mike's invite", ['GitHub emails it to you.', 'Open it and click', 'accept'], 'your email')
box(3, 0, 'todo', '4. Open Claude Code', ['Sign in, and connect', 'GitHub when it', 'asks'], 'claude.ai/code')
box(4, 0, 'todo', '5. Let Claude reach the hub', ['Under Network access,', 'allow the address', 'below'], 'brotherbeam-hub.vercel.app')
box(5, 0, 'todo', '6. Pick the hub and ask', ['Say what you want. Then', 'Create PR, wait for green', 'Tests, and Merge'], 'Brother-Beam/brotherbeam-hub')
for c in range(5): h(c, 0)
out.append('<text x="%d" y="%d" class="cap2">Nate and Pat: do these six things once, and you can build changes to the hub the way Mike does. Using the hub needs none of them.</text>' % (X[0], Y[0] - 18))
box(1, 1, 'claude', 'Claude inside the pages', ['Files the minutes from notes', 'or a transcript. Gives each', 'board topic its title'], 'Claude, called by Vercel')

box(0, 2, 'people', 'Founders use it', ['Post, add a file or folder,', 'log a meeting, set a', 'roadmap status'], 'any browser or phone')
box(1, 2, 'hub', 'The hub', ['One website for the company:', 'Our Library, Message Board,', 'Meeting Minutes, Our RoadMap'], 'Vercel')
box(2, 2, 'hub', 'The store', ['Keeps every post, meeting', 'and file. Posts are added,', 'never edited or lost'], 'Railway · files on Vercel')
box(3, 2, 'hub', 'The hub writes the email', ['It decides what is news', 'and who it is for. Every', 'rule is tested'], 'Vercel')
box(4, 2, 'claude', 'Claude delivers it', ['An hourly task sends it.', 'No email password is', 'kept at the site'], "Claude on Mike's Mac · Gmail")
box(5, 2, 'people', 'Founders are told', ['A tag or "email all three"', 'at once. The daily email.', 'The Sunday summary'], 'email')

box(0, 3, 'people', 'A founder wants a change', ['Types it in plain words,', 'or sends it from', 'Suggest a change'], 'Claude Code')
box(1, 3, 'claude', 'Claude reads the map', ['One short page, the index,', 'then only the notes the', 'job needs'], 'Claude Code · GitHub')
box(2, 3, 'claude', 'Claude builds it', ['Changes the page, records it', "for What's new, writes what", 'it learned in the notes'], 'Claude Code')
box(3, 3, 'guard', 'The tests', ['Over 1,000 checks run', 'on every change. A red', 'result keeps it out'], 'GitHub')
box(4, 3, 'guard', 'It goes live', ['The tested change is', 'merged and is on the', 'site in about a minute'], 'GitHub, then Vercel')
box(5, 3, 'hub', 'The hub is updated', ["It shows under What's new.", 'The suggestion clears', 'itself from the queue'], 'Vercel')

box(0, 4, 'people', 'We try an idea on ourselves', ['A first version of a tool,', 'such as a diagnostic,', 'run on Beam itself'], 'founders')
box(1, 4, 'claude', 'Claude builds it in the hub', ['The same route as any', 'other change to', 'the hub'], 'Claude Code · GitHub')
box(2, 4, 'guard', 'The tests', ['The same guard as', 'every other', 'change'], 'GitHub')
box(3, 4, 'hub', 'A trial page in the hub', ['Holds only our own or', 'made-up answers. Never', "a client's"], 'Vercel')
box(4, 4, 'people', 'We learn what works', ['Keep it, change it', 'or drop it'], 'founders')

box(0, 5, 'people', 'A design we have proven', ['Only the idea crosses.', 'No data, no accounts,', 'no shared parts'], 'founders')
box(1, 5, 'claude', 'Claude builds the tool', ['A separate private project,', 'with its own map, notes', 'and tests'], 'Claude Code · private GitHub')
box(2, 5, 'guard', 'Tests and a security check', ['Nothing reaches a client', 'untested or', 'unreviewed'], 'GitHub')
box(3, 5, 'client', "The tool's own home", ['Its own site, store,', 'accounts and keys. No', 'link to the hub'], 'to be chosen')
box(4, 5, 'client', 'Secure delivery', ['A private link and a', 'sign-in for each client.', 'Answers locked in transit'], 'sign-in: to be chosen')
box(5, 5, 'people', 'The client uses the tool', ['Their answers stay in the', 'tool. Only they and we', 'can read them'], 'any browser or phone')

v(1, 2, 1, both=True); label(X[1] + BW / 2, mid(1, 2), 'notes in, minutes out')
for c in range(5): h(c, 2)
v(0, 2, 3); label(X[0] + BW / 2, mid(2, 3), 'wants it different')
for c in range(5): h(c, 3)
v(5, 3, 2); label(X[5] + BW / 2, mid(2, 3), "in that day's email")
for c in range(4): h(c, 4)
for c in range(5): h(c, 5, dashed=True)
gy = Y[4] + BH + 34
arrow('M%d %d L%d %d L%d %d L%d %d' % (X[4] + BW / 2, Y[4] + BH + 4, X[4] + BW / 2, gy, X[0] + BW / 2, gy, X[0] + BW / 2, Y[5] - 8), dashed=True)
wy = Y[4] + BH + 70
out.append('<rect x="%d" y="%d" width="%d" height="26" fill="#F7F4EE"/>' % (X[0] + BW / 2 - 20, wy - 13, 40))
out.append('<path d="M%d %d L%d %d" stroke="#6B1F2A" stroke-width="5"/>' % (X[0] + BW / 2 + 24, wy, X[5] + BW, wy))
out.append('<path d="M%d %d L%d %d" stroke="#6B1F2A" stroke-width="5"/>' % (X[0], wy, X[0] + BW / 2 - 24, wy))
out.append('<rect x="%d" y="%d" width="700" height="30" fill="#F7F4EE"/><text x="%d" y="%d" text-anchor="middle" class="wall">The wall: no client answers in the hub, and nothing of the hub in the client tool</text>' % (X[2] + 40, wy - 15, X[2] + 390, wy + 6))
label(X[2] + BW / 2, gy + 5, 'only the design carries over')

out.append('<text x="%d" y="%d" class="cap">Every day: using the hub</text>' % (X[0], Y[2] - 18))
out.append('<text x="%d" y="%d" class="cap">When the hub should change: building it</text>' % (X[2], Y[3] - 18))
out.append('<text x="%d" y="%d" class="cap">Trying ideas on ourselves first: the hub is also our workshop</text>' % (X[0], Y[4] - 18))
out.append('<text x="%d" y="%d" class="cap">A tool for clients: separate from the hub. Planned, not built yet</text>' % (X[1], Y[5] - 18))
out.append('<text x="%d" y="%d" class="cap">The tools underneath, and what each one does for us</text>' % (X[0], Y[6] - 18))
for c, (t, l) in enumerate([
    ('GitHub', ["Holds the hub's pages, its", 'map and notes, and every', 'past version. Runs the tests']),
    ('Vercel', ['Serves the website, runs', 'its rules, and holds the', "Library's files"]),
    ('Railway', ['The database. Keeps posts,', 'meetings, the roadmap', 'and suggestions']),
    ('Claude', ['Builds every change, files', 'the minutes, titles topics', 'and delivers the email']),
    ('Gmail', ['Sends the emails, from', "Mike's account, through", 'the Claude task'])]):
    box(c, 6, 'tool', t, l)

ky = Y[6] + BH + 50
kx = X[0]
for i, (k, t) in enumerate([('people', 'People'), ('hub', 'The hub and what it keeps'), ('claude', 'Claude'), ('guard', 'Automatic guards'), ('client', 'The client tool'), ('todo', 'To do, once')]):
    xx = kx + [0, 110, 340, 450, 630, 800][i]
    out.append('<rect x="%d" y="%d" width="22" height="22" rx="5" fill="%s"/><text x="%d" y="%d" class="key">%s</text>' % (xx, ky, COL[k], xx + 32, ky + 16, t))
out.append('<rect x="%d" y="%d" width="120" height="22" rx="11" fill="#E4DFD4"/><text x="%d" y="%d" text-anchor="middle" class="tg">tool name</text><text x="%d" y="%d" class="key">The strip on a box names the tool that runs that step.</text>' % (kx + 960, ky, kx + 1020, ky + 16, kx + 1092, ky + 16))
out.append('<text x="%d" y="%d" class="key">Dashed arrows: planned, and not built yet. Nate and Pat are set up to build changes too; their first one has not been made yet.</text>' % (kx, ky + 56))

page = '''<!doctype html><html><head><meta charset="utf-8"><title>How the Beam hub works</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Newsreader:opsz,wght@6..72,500&display=swap" rel="stylesheet">
<style>html,body{margin:0;background:#F7F4EE}svg{display:block;font-family:Inter,"Helvetica Neue",Arial,sans-serif}
.h1{font-family:Newsreader,Georgia,serif;font-size:50px;font-weight:500;letter-spacing:-.5px;fill:#17191C}.intro{font-size:16.5px;fill:#17191C}.bt{font-size:14.5px;font-weight:600;fill:#17191C}.bd{font-size:13.5px;fill:#17191C}
.al{font-size:13px;fill:#17191C}.cap{font-size:15px;font-weight:500;fill:#55585D}.key{font-size:15px;fill:#17191C}.cap2{font-size:17px;font-weight:600;fill:#17191C}.wall{font-size:16px;font-weight:600;fill:#6B1F2A}.tg{font-size:12.5px;font-weight:500;fill:#17191C}</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d">
<defs><pattern id="g" width="90" height="90" patternUnits="userSpaceOnUse"><path d="M90 0H0V90" fill="none" stroke="#f1f1f1"/></pattern>
<marker id="a" viewBox="0 0 12 12" refX="9" refY="6" markerWidth="9" markerHeight="9" orient="auto"><path d="M2 2L9 6L2 10" fill="none" stroke="#17191C" stroke-width="1.6"/></marker>
<marker id="b" viewBox="0 0 12 12" refX="3" refY="6" markerWidth="9" markerHeight="9" orient="auto"><path d="M10 2L3 6L10 10" fill="none" stroke="#17191C" stroke-width="1.6"/></marker></defs>
<rect width="100%%" height="100%%" fill="#F7F4EE"/>
<rect x="61" y="36" width="34" height="6" fill="#6B1F2A"/>
<text x="60" y="92" class="h1">How the Beam hub works</text>
<text x="60" y="132" class="intro">The hub is where the three of us run the company: what we have, what we think, what we agreed and who is doing what.</text>
<text x="60" y="156" class="intro">We use it by posting, uploading and logging meetings. We change it, and build new tools, by asking Claude in plain words.</text>
<text x="60" y="180" class="intro">Clients never use the hub. A tool for a client is a separate thing behind a wall, so their answers and their business stay secret.</text>
%s
</svg></body></html>''' % (W, H, W, H, '\n'.join(out))
open('index.html', 'w', encoding='utf-8').write(page)
print('ok')
