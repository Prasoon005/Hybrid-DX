"""PDF reports for one scan and for a whole health check, laid out like a lab report.

Built in memory and never written to disk. ReportLab reads tags such as <img>
inside text, so every stored string goes through _text(), which turns them back
into plain characters. The wording matches the site; tests keep the two in step.
"""
import io
import math
import unicodedata
from datetime import datetime
from functools import partial
from xml.sax.saxutils import escape

from PIL import Image as PILImage
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfgen.canvas import Canvas
from reportlab.platypus import (Flowable, HRFlowable, Image, KeepTogether, Paragraph, SimpleDocTemplate,
                                Spacer, Table, TableStyle)

from .models_db import CheckSession, Note, Report, Scan, User
from .risk import level_of, unsure
from .routing import catalogue

DISCLAIMER = ("This is a student research project, not a medical device. Results can be wrong. "
              "See a doctor for any health concern.")
MODULES = {"skin": "Skin", "brain": "Brain", "eye": "Eye", "hair": "Hair and scalp", "diabetes": "Diabetes",
           "heart": "Heart", "xray": "Chest X-ray"}
PRETTY = {"notumor": "No tumour", "glioma": "Glioma", "meningioma": "Meningioma", "pituitary": "Pituitary tumour",
          "cataract": "Cataract", "diabetic_retinopathy": "Diabetic retinopathy", "glaucoma": "Glaucoma",
          "normal": "Normal"}
FIELDS = {  # reading: (name, unit)
    "diabetes": {"Pregnancies": ("Pregnancies", "times"), "Glucose": ("Glucose", "mg/dL"),
                 "BloodPressure": ("Blood pressure (lower)", "mmHg"), "SkinThickness": ("Skin fold", "mm"),
                 "Insulin": ("Insulin", "µU/mL"), "BMI": ("BMI", "kg/m²"),
                 "DiabetesPedigreeFunction": ("Family history score", ""), "Age": ("Age", "years")},
    "heart": {"Age": ("Age", "years"), "Sex": ("Sex", ""), "ChestPainType": ("Chest pain type", ""),
              "RestingBP": ("Resting blood pressure", "mmHg"), "Cholesterol": ("Cholesterol", "mg/dL"),
              "FastingBS": ("Fasting blood sugar over 120", ""), "RestingECG": ("Resting ECG", ""),
              "MaxHR": ("Max heart rate", "bpm"), "ExerciseAngina": ("Chest pain on exercise", ""),
              "Oldpeak": ("ST depression", "mm"), "ST_Slope": ("ST slope", "")},
}
OPTIONS = {"heart": {
    "Sex": {"M": "Male", "F": "Female"},
    "ChestPainType": {"ASY": "None", "ATA": "Atypical", "NAP": "Non-anginal", "TA": "Typical"},
    "RestingECG": {"Normal": "Normal", "ST": "ST-T change", "LVH": "LVH"},
    "ExerciseAngina": {"N": "No", "Y": "Yes"},
    "ST_Slope": {"Up": "Up", "Flat": "Flat", "Down": "Down"},
    "FastingBS": {"0": "No", "1": "Yes"}}}
TITLES = {"high": "See a doctor soon", "moderate": "Worth a check-up", "low": "Nothing stands out"}
LINKED = {"metabolic": "Blood sugar", "cardiovascular": "Heart and circulation",
          "vision": "Signs of diabetic retinopathy"}
ORDER = {"high": 0, "moderate": 1, "low": 2}

INK, MUTED, ACCENT, LINE = HexColor("#243b30"), HexColor("#5b6a5e"), HexColor("#315c49"), HexColor("#dad8c9")
TONES = {"high": HexColor("#963a2f"), "moderate": HexColor("#84561c"), "low": ACCENT}
HEAT = [(0, 49, 92, 73), (.35, 122, 152, 112), (.6, 236, 212, 138), (.8, 222, 138, 62), (1, 168, 36, 26)]

MARGIN = 18 * mm
WIDTH = A4[0] - 2 * MARGIN
BODY = ParagraphStyle("body", fontName="Helvetica", fontSize=9.5, leading=14, textColor=INK)
SMALL = ParagraphStyle("small", BODY, fontSize=8.5, leading=12, textColor=MUTED)
BOLD = ParagraphStyle("bold", BODY, fontName="Helvetica-Bold")
H1 = ParagraphStyle("h1", BODY, fontName="Times-Roman", fontSize=26, leading=30)
H2 = ParagraphStyle("h2", BODY, fontName="Times-Roman", fontSize=15, leading=19, spaceBefore=16, spaceAfter=6)


# ---------- text ----------

def _plain(value) -> str:
    """Only characters the PDF fonts have; anything else becomes "?"."""
    s = unicodedata.normalize("NFC", str(value)).replace("\r\n", "\n")
    s = "".join("?" if unicodedata.category(c) == "Cc" and c != "\n" else c for c in s)
    return s.encode("cp1252", "replace").decode("cp1252")


def _text(value) -> str:
    return escape(_plain(value)).replace("\n", "<br/>")


def _name(user: User) -> str:
    """A name that would lose letters is replaced, not printed half."""
    name = unicodedata.normalize("NFC", user.name)
    return name if _plain(name) == name else f"{user.role.capitalize()} #{user.id}"


def pretty(label: str) -> str:
    return PRETTY.get(label, label)


def _match(label: str, not_sure: bool) -> str:
    return f"{'Not sure, closest match' if not_sure else 'Most likely'}: {_text(pretty(label))}"


def _percent(p: float) -> str:
    return f"{math.floor(p * 100 + .5)}%"          # rounds like the site does


def link_sentence(link: dict) -> str:
    source, target = LINKED[link["source"]], LINKED[link["target"]].lower()
    before, after = _percent(link["before"]), _percent(link["after"])
    if before == after:
        return f"{source} at {_percent(link['p_source'])} also points to {target}, which was already at {after}."
    return f"{source} at {_percent(link['p_source'])} raised {target} from {before} to {after}."


def _date(when: datetime) -> str:
    return f"{when.day} {when:%B %Y}, {when:%H:%M} UTC"


# ---------- page ----------

class _Pages(Canvas):
    """Draws the footer once the number of pages is known."""

    def __init__(self, *args, footer, **kwargs):
        super().__init__(*args, **kwargs)
        self._footer, self._done = footer, []

    def showPage(self):
        self._done.append(dict(self.__dict__))
        self._startPage()

    def save(self):
        for i, page in enumerate(self._done, 1):
            self.__dict__.update(page)
            self.setStrokeColor(LINE)
            self.line(MARGIN, 19 * mm, A4[0] - MARGIN, 19 * mm)
            self.setFillColor(MUTED)
            self.setFont("Helvetica", 7.5)
            self.drawString(MARGIN, 14.5 * mm, DISCLAIMER)
            self.drawRightString(A4[0] - MARGIN, 10.5 * mm, f"Page {i} of {len(self._done)}")
            self.drawString(MARGIN, 10.5 * mm, self._footer)
            super().showPage()
        super().save()


class _Bar(Flowable):
    """The risk as a bar; the part added by another result is lighter."""

    def __init__(self, raw: float, final: float, tone, width=42 * mm):
        super().__init__()
        self.raw, self.final, self.tone, self.width, self.height = raw, final, tone, width, 4

    def draw(self):
        c = self.canv
        c.setFillColor(LINE)
        c.rect(0, 0, self.width, self.height, stroke=0, fill=1)
        c.setFillColor(self.tone)
        c.rect(0, 0, self.width * self.raw, self.height, stroke=0, fill=1)
        c.setFillAlpha(.45)
        c.rect(self.width * self.raw, 0, self.width * (self.final - self.raw), self.height, stroke=0, fill=1)


def _build(kind: str, number: str, when: datetime, patient: User, story: list) -> bytes:
    out = io.BytesIO()
    title = f"Hybrid DX {number}"
    doc = SimpleDocTemplate(out, pagesize=A4, leftMargin=MARGIN - 6, rightMargin=MARGIN - 6, topMargin=15 * mm,   # ReportLab adds 6pt itself
                            bottomMargin=23 * mm, title=title, author="Hybrid DX", invariant=1)
    right = ParagraphStyle("right", SMALL, alignment=2)
    sex = {"M": "Male", "F": "Female"}.get(patient.sex, "Not given")
    age = f"About {when.year - patient.birth_year}" if patient.birth_year else "Not given"
    head = Table([[Paragraph("Hybrid DX", ParagraphStyle("logo", H1, fontSize=19, leading=24, textColor=ACCENT)),
                   Paragraph(f"<b>{kind}</b><br/>{number}<br/>{_date(when)}", right)]],
                 colWidths=[WIDTH / 2] * 2, style=[("VALIGN", (0, 0), (-1, -1), "BOTTOM"),
                                                  ("LEFTPADDING", (0, 0), (0, -1), 0), ("RIGHTPADDING", (-1, 0), (-1, -1), 0)])
    who = Table([[[Paragraph(label, SMALL), Paragraph(_text(value), BOLD)] for label, value in
                  (("Patient", _name(patient)), ("Age", age), ("Sex", sex), ("Patient number", patient.id))]],
                colWidths=[WIDTH - 90 * mm, 30 * mm, 30 * mm, 30 * mm],
                style=[("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (0, -1), 0)])
    doc.build([head, HRFlowable(width="100%", thickness=1.4, color=ACCENT, spaceBefore=4, spaceAfter=6), who,
               Spacer(1, 16), *story], canvasmaker=partial(_Pages, footer=title))
    return out.getvalue()


def _table(rows: list, widths: list) -> Table:
    style = [("LINEBELOW", (0, 0), (-1, -1), .6, LINE), ("LINEABOVE", (0, 0), (-1, 0), .6, LINE),
             ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("LEFTPADDING", (0, 0), (0, -1), 0),
             ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]
    return Table(rows, colWidths=widths, style=TableStyle(style))


def _tone(level: str | None) -> ParagraphStyle:
    return ParagraphStyle(f"tone-{level}", BOLD, textColor=TONES.get(level, MUTED))


# ---------- one scan ----------

def _open(data: bytes | None) -> PILImage.Image | None:
    if not data:
        return None
    try:
        img = PILImage.open(io.BytesIO(data), formats=("JPEG",)).convert("RGB")
    except (OSError, ValueError):
        return None
    img.thumbnail((900, 900))
    return img


def _heat(t: float) -> tuple:
    for a, b in zip(HEAT, HEAT[1:]):
        if t <= b[0]:
            k = (t - a[0]) / (b[0] - a[0])
            return tuple(round(x + (y - x) * k) for x, y in zip(a[1:], b[1:]))
    return HEAT[-1][1:]


def _overlay(img: PILImage.Image, cam) -> PILImage.Image | None:
    """The photo with the heatmap on top, in the colours the site uses."""
    try:
        rows, cols = len(cam), len(cam[0])
        cells = [min(1.0, max(0.0, float(v))) for row in cam for v in row]
        if len(cells) != rows * cols or not cells or any(v != v for row in cam for v in row):
            return None
    except (TypeError, ValueError, IndexError, KeyError):
        return None
    grid = PILImage.new("RGBA", (cols, rows))
    grid.putdata([(*_heat(t), round(255 * .6 * t ** .7)) for t in cells])
    return PILImage.alpha_composite(img.convert("RGBA"), grid.resize(img.size, PILImage.Resampling.BICUBIC)).convert("RGB")


def _picture(img: PILImage.Image, caption: str) -> list:
    data = io.BytesIO()
    img.save(data, "JPEG", quality=88)
    scale = min(70 * mm / img.width, 70 * mm / img.height)
    return [Image(data, img.width * scale, img.height * scale, hAlign="LEFT"), Spacer(1, 4), Paragraph(caption, SMALL)]


def _pictures(image: bytes | None, cam) -> list:
    img = _open(image)
    if img is None:
        return [Paragraph("Image not available.", SMALL)]
    over = _overlay(img, cam)
    second = _picture(over, "Warmer areas counted most towards the result.") if over else \
        [Paragraph("No heatmap was saved for this scan.", SMALL)]
    return [Table([[_picture(img, "The image that was checked."), second]], colWidths=[WIDTH / 2] * 2,
                  style=[("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (0, -1), 0)])]


def _readings(module: str, inputs: dict | None) -> list:
    fields, options, cells = FIELDS.get(module, {}), OPTIONS.get(module, {}), []
    for key, value in (inputs or {}).items():
        name, unit = fields.get(key, (key, ""))
        shown = "Not given" if value is None else options.get(key, {}).get(str(value), value)
        cells.append([Paragraph(_text(name), BODY), Paragraph(_text(f"{shown} {unit}".strip()), BOLD)])
    if not cells:
        return [Paragraph("No readings were saved with this scan.", SMALL)]
    blank = [Paragraph("", BODY)] * 2
    rows = [cells[i] + (cells[i + 1] if i + 1 < len(cells) else blank) for i in range(0, len(cells), 2)]
    return [_table(rows, [WIDTH * .29, WIDTH * .21] * 2)]


def _notes(notes) -> list:
    """notes: (note, doctor) pairs, oldest first."""
    story = [Paragraph("Notes from your doctor", H2)] if notes else []
    for note, doctor in notes:      # plain paragraphs, so a long note can run over pages
        story += [Paragraph(f"{_text(_name(doctor))}, {_date(note.created_at)}", SMALL), Paragraph(_text(note.text), BODY), Spacer(1, 8)]
    return story


def scan_pdf(scan: Scan, patient: User, image: bytes | None, notes: list[tuple[Note, User]] = ()) -> bytes:
    tabular, result = scan.input_kind == "tabular", scan.result
    story = [Paragraph(f"{_text(MODULES.get(scan.module, scan.module))} scan", SMALL)]
    if tabular and scan.risk is not None:
        level = level_of(scan.risk)
        story.append(Paragraph(f"{level.capitalize()} risk, {_percent(scan.risk)}",
                               ParagraphStyle("answer", H1, textColor=TONES[level])))
    else:
        story.append(Paragraph(_match(result.get("label", "Not known"), unsure(scan.module, result)), H1))
        if unsure(scan.module, result):
            story.append(Paragraph("The model is not sure about this picture. Do not rely on this answer.", BODY))
    if tabular:
        story += [Paragraph("Readings", H2), *_readings(scan.module, scan.inputs)]
    else:
        story += [Spacer(1, 12), *_pictures(image, result.get("cam"))]
    rows = [[Paragraph(_text(pretty(p["label"])), BOLD if i == 0 else BODY),
             _Bar(p["probability"], p["probability"], ACCENT, 60 * mm), Paragraph(f"{p['probability'] * 100:.1f}%", BOLD if i == 0 else BODY)]
            for i, p in enumerate(result.get("probabilities", []))]
    if rows:
        story.append(KeepTogether([Paragraph("How sure the model was", H2),
                                   _table(rows, [WIDTH - 90 * mm, 66 * mm, 24 * mm])]))
    story += _notes(notes)
    return _build("Scan report", f"HDX-S-{scan.id:04d}", scan.created_at, patient, story)


# ---------- the whole check ----------

def _system_row(s: dict) -> list:
    name = [Paragraph(_text(s["name"]), BOLD)]
    if s["module"] not in FIELDS:
        name.append(Paragraph(_match(s["finding"], s.get("unsure", False)), SMALL))
    if s["level"] is None:
        return [name, Paragraph("No risk score", SMALL), "", ""]
    before, after = _percent(s["p_raw"]), _percent(s["p_final"])
    if before != after:
        name.append(Paragraph(f"Raised from {before} to {after} by another result.", SMALL))
    tone = _tone(s["level"])
    return [name, Paragraph(s["level"].capitalize(), tone), _Bar(s["p_raw"], s["p_final"], TONES[s["level"]]), Paragraph(after, tone)]


def report_pdf(report: Report, patient: User, session: CheckSession, notes: list[tuple[Note, User]] = ()) -> bytes:
    f = report.fusion
    checked = sorted((s for s in f["systems"] if s["checked"]), key=lambda s: (ORDER.get(s["level"], 3), -(s["p_final"] or 0)))
    missing = [s["name"] for s in f["systems"] if not s["checked"]]
    noticed = [s["text"] for s in catalogue() if s["id"] in session.symptoms]
    names = {s["id"]: s["name"] for s in f["systems"]}

    title = ParagraphStyle("answer", H1, textColor=TONES.get(f["overall"], INK))
    story = [Paragraph(TITLES.get(f["overall"], "Your report"), title), Spacer(1, 4), Paragraph(_text(f["summary"]), BODY)]
    if noticed:
        story.append(Paragraph(f"Symptoms noticed: {_text(', '.join(noticed))}", SMALL))
    story += [Paragraph("Results", H2), _table([_system_row(s) for s in checked], [WIDTH - 90 * mm, 28 * mm, 46 * mm, 16 * mm])]
    if missing:
        story += [Spacer(1, 6), Paragraph(f"Not checked: {_text(', '.join(missing))}", SMALL)]
    story.append(KeepTogether([Paragraph("What to do next", H2), _table(
        [[Paragraph(_text(names[r["system"]]), BOLD), Paragraph(_text(r["text"]), BODY)] for r in f["recommendations"]],
        [50 * mm, WIDTH - 50 * mm])]))

    links = [p for l in f["links"] for p in (Paragraph(_text(link_sentence(l)), BODY), Paragraph(_text(l["reason"]), SMALL), Spacer(1, 6))]
    links.append(Paragraph("These links follow known medical relationships. Their strength was set by hand, not learned from data. "
                           "A link can only raise a risk, never lower it." if links else "No results affected each other.", SMALL))
    story.append(KeepTogether([Paragraph("How this was combined", H2), *links]))

    story += _notes(notes)
    return _build("Combined health report", f"HDX-R-{report.id:04d}", report.created_at, patient, story)
