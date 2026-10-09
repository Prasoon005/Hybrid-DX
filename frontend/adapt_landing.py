"""Turn the Stratum hero page (from your Motion Sites prompt) into the Hybrid DX landing page.

  python frontend/adapt_landing.py path/to/stratum/index.html

Writes frontend/index.html. Copy the Stratum assets/ folder into frontend/ as well.
Only text and links change; layout, animation and video logic stay as they are.
The six rail items keep their internal ids (vision, expression, ...), so the
video files keep their names.
"""
import re
import sys
from pathlib import Path

src = Path(sys.argv[1] if len(sys.argv) > 1 else "index.html")
html = src.read_text(encoding="utf-8")
missed = []


def sub(pattern, repl, regex=False, count=1):
    global html
    if regex:
        new, n = re.subn(pattern, lambda m: repl, html, count=count, flags=re.S)
    else:
        n = html.count(pattern)
        new = html.replace(pattern, repl)
    if n == 0:
        missed.append(pattern[:60])
    html = new


COPY = {
    "vision": ("OVERVIEW", ["One upload, ", "six trained models"], [
        "Hybrid Disease Detector pairs four image classifiers with two clinical-data",
        "models behind a single API. Choose a module, upload a scan or enter",
        "your readings, and get a ranked prediction with a confidence score, for",
        "screening support only."]),
    "expression": ("SKIN", ["Read the surface, ", "catch it early"], [
        "A fine-tuned EfficientNet looks at a photo of a skin lesion and ranks",
        "seven lesion types from the HAM10000 dermatoscopy set, from benign",
        "moles to melanoma, with a confidence score beside every",
        "class."]),
    "craftsmanship": ("BRAIN", ["Four classes, ", "one MRI slice"], [
        "Upload a single MRI slice and the model separates glioma, meningioma",
        "and pituitary tumours from scans with no tumour, trained on",
        "thousands of labelled images and checked on a held-out",
        "test set."]),
    "refinement": ("EYE", ["The retina ", "tells its story"], [
        "Retinal fundus photographs are sorted into cataract, glaucoma,",
        "diabetic retinopathy or normal. This module expects fundus camera",
        "images from an eye clinic rather than phone photos of",
        "the eye."]),
    "balance": ("HAIR", ["Scalp and hair, ", "seen up close"], [
        "A scalp photograph is matched against common hair and scalp conditions.",
        "It is trained on the smallest dataset of the six, so its",
        "confidence scores deserve more caution than those of the other",
        "modules."]),
    "origin": ("VITALS", ["Numbers in, ", "risk estimate out"], [
        "Two tabular models estimate diabetes and heart disease risk from",
        "routine readings such as glucose, blood pressure, BMI and",
        "cholesterol. The form is generated from the trained model, field by",
        "field."]),
}
OLD_RAIL = ["VISION", "EXPRESSION", "CRAFTSMANSHIP", "REFINEMENT", "BALANCE", "ORIGIN"]

# head
sub(r"<title>.*?</title>", "<title>Hybrid DX — One upload, six trained models</title>", regex=True)
sub(r'<meta name="description" content=".*?">',
    '<meta name="description" content="Hybrid Disease Detector: skin, brain, eye, hair, diabetes and heart models behind one interface.">', regex=True)
sub('aria-label="Stratum — home"', 'aria-label="Hybrid DX — home"')
sub(r'aria-label="A stone arch[^"]*"', 'aria-label="Background film"', regex=True)

# wordmark: the Stratum path becomes live text in the label face
sub(r'<svg viewBox="0 0 163 19".*?</svg>',
    '<svg viewBox="0 0 163 19" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">'
    '<text x="1" y="16.5" font-family="\'Chakra S\',\'Inter S\',sans-serif" font-weight="700" '
    'font-size="18" textLength="160" lengthAdjust="spacing">HYBRID DX</text></svg>', regex=True)

# nav: five links into the detector
links = [("skin", "SKIN"), ("brain", "BRAIN"), ("eye", "EYE"), ("hair", "HAIR"), ("diabetes", "VITALS")]
sub(r'(?<=<div class="links lbl">).*?(?=</div>)',
    "\n        " + "".join('<a href="app.html#%s"><span class="t">%s</span></a>' % l for l in links) + "\n      ",
    regex=True)
sub('href="#enter"', 'href="app.html"')

# rail labels
for old, key in zip(OLD_RAIL, COPY):
    sub('<span class="t">%s</span>' % old, '<span class="t">%s</span>' % COPY[key][0])

# first-screen copy
first = COPY["vision"]
sub(r'(?<=<h1 class="headline">).*?(?=</h1>)',
    '<span class="hrow"><span class="hrise">%s</span></span><span class="hrow"><span class="hrise">%s</span></span>'
    % tuple(first[1]), regex=True)
sub(r'(?<=<p class="blurb">).*?(?=</p>)', "<br>\n        ".join(first[2]), regex=True)

# chapter copy table in the script
js = "var COPY = {\n" + ",\n".join(
    "    %s: [[%r, %r],\n      [%s]]" % (k, v[1][0], v[1][1], ",\n       ".join(repr(s) for s in v[2]))
    for k, v in COPY.items()) + "\n  };"
sub(r"var COPY = \{.*?\n  \};", js, regex=True)

# calls to action
sub("UNCOVER OUR APPROACH", "OPEN THE DETECTOR")
sub("SCROLL TO UNCOVER", "START A SCAN")
sub('href="#approach"', 'href="app.html"')
sub("TALK WITH US", "API DOCS")
sub('href="#contact"', 'href="/docs"')

# MENU only opens the nav panel at 830px and below; hide it where it does nothing
sub("</style>", "@media (min-width: 831px){ .menu{display:none} }\n</style>")

# AUDIO becomes real narration (voice.js + content.js). Browsers only allow speech
# after a click, so it starts OFF and the first click on it switches it on.
sub('<button class="audio lbl" type="button" aria-pressed="true">',
    '<button class="audio lbl muted" type="button" aria-pressed="false">')
sub('<span class="t">AUDIO ON</span>', '<span class="t">AUDIO OFF</span>')
NARRATION = """<script src="voice.js"></script>
<script src="content.js"></script>
<script>
(function(){
  "use strict";
  var V = window.HDXVoice, C = window.HDX_CONTENT, audio = document.querySelector('.audio');
  if (!audio) return;
  if (!V || !V.supported || !C){ audio.style.visibility = 'hidden'; return; }
  var label = audio.querySelector('.t'), hov, greetingNow = false;
  var RM = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var GREET = V.greeting() + ', welcome to Hybrid D X. Six medical A I models, one place. ' +
    'Hover over any chapter and I will explain it, or open the detector to start a scan.';

  function syncButton(on){
    audio.setAttribute('aria-pressed', String(on)); audio.classList.toggle('muted', !on);
    label.dataset.text = on ? 'AUDIO ON' : 'AUDIO OFF'; label.textContent = label.dataset.text;
  }
  /* the greeting plays once per browser tab; coming back to this page stays quiet */
  function greeted(){ try { return !!sessionStorage.getItem('hdx-greeted'); } catch (e) { return false; } }
  function greet(){
    if (greeted()) return false;
    return V.speak(GREET, { queue: true,
      onstart: function(){ greetingNow = true; try { sessionStorage.setItem('hdx-greeted', '1'); } catch (e) {} },
      onend: function(){ greetingNow = false; } });
  }

  function textFor(key){
    if (C.modules[key]) return C.modules[key].short;
    if (key === 'vitals' || key === 'diabetes' || key === 'heart') return C.vitals;
    return key;
  }
  function chapterText(id){ var v = C.landing[id]; return v ? textFor(v) : ''; }
  function currentChapter(){
    var a = document.querySelector('.index li.on a');
    return a ? a.getAttribute('href').slice(1) : 'vision';
  }
  /* hover narration waits politely while the greeting is still playing */
  function later(text){
    clearTimeout(hov);
    if (!text || (greetingNow && V.speaking())) return;
    hov = setTimeout(function(){ V.speak(text); }, 320);
  }

  /* first visit: ask; later visits: restore the answer and greet once per tab */
  if (V.enabled()) syncButton(true);
  if (!V.asked()){
    setTimeout(function(){
      V.ask(function(yes){ syncButton(yes); if (yes) greet(); });
    }, RM ? 0 : 1700);
  } else if (V.enabled()) greet();

  /* the page's own handler has already flipped aria-pressed by the time this runs */
  audio.addEventListener('click', function(){
    var on = audio.getAttribute('aria-pressed') === 'true';
    V.setEnabled(on);
    if (on && !greet()) V.speak(chapterText(currentChapter()));
  });

  [].forEach.call(document.querySelectorAll('.index a'), function(a){
    var id = a.getAttribute('href').slice(1);
    a.addEventListener('click', function(){
      if (a.dataset.auto) return;   /* chapters that advance on their own stay quiet */
      clearTimeout(hov); V.speak(chapterText(id));
    });
    a.addEventListener('pointerenter', function(e){ if (e.pointerType === 'mouse') later(chapterText(id)); });
    a.addEventListener('pointerleave', function(){ clearTimeout(hov); });
  });
  [].forEach.call(document.querySelectorAll('.links a'), function(a){
    var id = (a.getAttribute('href').split('#')[1]) || '';
    a.addEventListener('pointerenter', function(e){ if (e.pointerType === 'mouse') later(textFor(id)); });
    a.addEventListener('pointerleave', function(){ clearTimeout(hov); });
  });
})();
</script>
<script src="fx.js"></script>
<script src="landing.js"></script>
</body>"""
sub("</body>", NARRATION)

out = Path(__file__).resolve().parent / "index.html"
out.write_text(html, encoding="utf-8")
print("Wrote", out)
if missed:
    print("These pieces were not found, so they were left unchanged:")
    for m in missed:
        print("  -", m)
