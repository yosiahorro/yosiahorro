"""Pasa la plantilla de precios a tarifas.json. Si hay un error, no escribe nada.
Uso: python3 actualizar.py plantilla.xlsx ../web/tarifas.json"""
import sys, json, os, datetime as dt
from openpyxl import load_workbook
wb = load_workbook(sys.argv[1], data_only=True); err = []
def num(v, donde, lo, hi, vacio=False):
    if v is None or str(v).strip() == "":
        if not vacio: err.append(f"{donde}: falta el dato")
        return None
    try: x = float(str(v).replace("€", "").strip().replace(",", "."))
    except ValueError: err.append(f"{donde}: '{v}' no es un número"); return None
    if not lo <= x <= hi: err.append(f"{donde}: {x} está fuera de lo normal ({lo} a {hi}). Revisa las unidades")
    return x
def fecha(v, donde):
    if v is None or str(v).strip() == "": return None
    if isinstance(v, dt.datetime): return v.date().isoformat()
    try: return dt.datetime.strptime(str(v).strip(), "%d/%m/%Y").date().isoformat()
    except ValueError: err.append(f"{donde}: fecha '{v}' no válida, usa dd/mm/aaaa")
def filas(hoja):
    s = wb[hoja]; cab = [str(c.value or "").split(" (")[0].strip() for c in s[1]]
    for i, r in enumerate(s.iter_rows(min_row=2, values_only=True), 2):
        if any(v not in (None, "") for v in r): yield f"{hoja}, fila {i}", dict(zip(cab, r))
SIGLAS = {"24H": "24 h"}
def limpio(v):
    v = " ".join(str(v or "").split())
    return " ".join(SIGLAS.get(w, w.capitalize() if i == 0 or not v.upper().startswith("TARIFA") else w.lower()) for i, w in enumerate(v.split())) if v.isupper() else v
def comun(d, f):
    m = str(f.get("Oferta del mes") or "").strip().lower()
    if m not in ("", "sí", "si", "no"): err.append(f"{d}: Oferta del mes debe ser Sí o quedar vacía")
    for k in ("Compañía", "Tarifa"):
        if not str(f[k] or "").strip(): err.append(f"{d}: falta {k}")
    fac = str(f["Factura"] or "").strip()
    if fac not in ("Electrónica", "Papel", "Electrónica o papel"): err.append(f"{d}: Factura no válida")
    return dict(compania=limpio(f["Compañía"]), tarifa=limpio(f["Tarifa"]), duracion=num(f["Duración del precio"], d+", duración", 1, 120),
      permanencia=num(f["Permanencia"], d+", permanencia", 0, 60), factura=fac, hasta=fecha(f["Válida hasta"], d), comentario=str(f["Comentario"] or "").strip(),
      **(dict(mes=True, motivo=str(f.get("Por qué la recomiendas") or "").strip()) if m in ("sí", "si") else {}))
luz, gas = [], []
for d, f in filas("Luz"):
    t = str(f["Tipo de precio"] or "").strip()
    if t not in ("24 horas", "3 periodos"): err.append(f"{d}: Tipo de precio no válido")
    n = 3 if t == "3 periodos" else 1
    luz.append(comun(d, f) | dict(potencia=[num(f[f"Potencia P{i}"], f"{d}, potencia P{i}", 0, .5) for i in (1, 2)], consumo=[num(f[f"Consumo P{i}"], f"{d}, consumo P{i}", .01, 1) for i in range(1, n+1)]))
    if n == 1 and any(f[f"Consumo P{i}"] not in (None, "", f["Consumo P1"]) for i in (2, 3)): err.append(f"{d}: es de 24 horas pero tiene otro precio en P2 o P3")
for d, f in filas("Gas"):
    p = str(f["Peaje"] or "").strip()
    if p not in ("RL.1", "RL.2", "RL.3"): err.append(f"{d}: Peaje no válido")
    gas.append(comun(d, f) | dict(peaje=p, fijo=num(f["Coste fijo P1"], d+", coste fijo", 0, 60), consumo=num(f["Consumo P1"], d+", consumo", .01, 1)))
# Las filas de ejemplo solo cuentan mientras no haya ninguna real
if any(not x["compania"].startswith("Ejemplo") for x in luz+gas):
    luz, gas = ([x for x in l if not x["compania"].startswith("Ejemplo")] for l in (luz, gas))
if sum("mes" in x for x in luz+gas) > 1: err.append("Hay más de una oferta del mes. Deja Sí en una sola fila")
if err: sys.exit("No se ha actualizado nada:\n" + "\n".join(err))
# Si hay un vídeo de la oferta junto a la web, se enlaza solo
video = "oferta-mes.mp4" if os.path.exists(os.path.join(os.path.dirname(sys.argv[2]) or ".", "oferta-mes.mp4")) else None
json.dump(dict(video=video, actualizado=dt.date.today().isoformat(), ejemplo=any(x["compania"].startswith("Ejemplo") for x in luz+gas), luz=luz, gas=gas), open(sys.argv[2], "w"), ensure_ascii=False, indent=1)
print(f"{len(luz)} tarifas de luz y {len(gas)} de gas")
