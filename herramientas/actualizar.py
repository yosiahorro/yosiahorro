"""Pasa la plantilla de precios, nueva o antigua, a tarifas.json. Si hay un error, no escribe nada.
Uso: python3 actualizar.py plantilla.xlsx ../web/tarifas.json [../privado/condiciones.json] [mes de los precios variables, AAAA-MM]

tarifas.json es PÚBLICO. Los meses antes de avisar son internos: van solo al tercer archivo, que no se sube a GitHub ni a web/.
Junto a él se escribe tarifas-panel.json, con todas las tarifas para Estudios. La web lleva las de negocio 2.0TD y 3.0TD; de 6.1TD y gas de negocio, solo las recomendadas,
comisiones.json, con lo que pagan las compañías (también solo para Estudios),
y catalogo.json, con todas las tarifas vistas, también las retiradas: las que llevan No en Disponible, las vencidas y las que desaparecen de la hoja."""
import sys, json, os, re, unicodedata, datetime as dt
from openpyxl import load_workbook
from hojas import es_nueva, lee

err, SI = [], ("sí", "si")
MAX_HOGAR, MAX_NEGOCIO = 4, 2
# Mes al que corresponden los precios variables: el de hoy, o el que se indique
MES_PRECIOS = sys.argv[4] if len(sys.argv) > 4 else f"{dt.date.today():%Y-%m}"
if not re.fullmatch(r"20\d\d-(0[1-9]|1[0-2])", MES_PRECIOS): sys.exit("El mes de los precios debe ir como AAAA-MM")

def num(v, donde, lo, hi):
    if v is None or str(v).strip() == "": err.append(f"{donde}: falta el dato"); return None
    try: x = float(str(v).replace("€", "").strip().replace(",", "."))
    except ValueError: err.append(f"{donde}: '{v}' no es un número"); return None
    if not lo <= x <= hi: err.append(f"{donde}: {x} está fuera de lo normal ({lo} a {hi}). Revisa las unidades")
    return x

def fecha(v, donde):
    if v is None or str(v).strip() == "": return None
    if isinstance(v, dt.datetime): return v.date().isoformat()
    try: return dt.datetime.strptime(str(v).strip(), "%d/%m/%Y").date().isoformat()
    except ValueError: err.append(f"{donde}: fecha '{v}' no válida, usa dd/mm/aaaa")

def marca(f, k, d):
    m = str(f.get(k) or "").strip().lower()
    if m not in ("", "no", *SI): err.append(f"{d}: {k} debe ser Sí o quedar vacía")
    return m in SI

SIGLAS = {"24H": "24 h"}
def limpio(v):
    v = " ".join(str(v or "").split())
    return " ".join(SIGLAS.get(w, w.capitalize() if i == 0 or not v.upper().startswith("TARIFA") else w.lower()) for i, w in enumerate(v.split())) if v.isupper() else v

# Igual que slug() de web/panel/calculo.js: con esto se reconoce cada tarifa
def slug(o):
    t = "".join(c for c in unicodedata.normalize("NFD", f"{o['compania']} {o['tarifa']}") if not "\u0300" <= c <= "\u036f")
    return re.sub(r"[^a-z0-9]+", "-", t.lower()).strip("-")

def comun(d, f):
    for k in ("Compañía", "Tarifa"):
        if not str(f[k] or "").strip(): err.append(f"{d}: falta {k}")
    fac = str(f["Factura"] or "").strip()
    if fac not in ("Electrónica", "Papel", "Electrónica o papel"): err.append(f"{d}: Factura no válida")
    mes, dest = marca(f, "Oferta del mes", d), marca(f, "Recomendada", d)
    mp = marca(f, "Precio variable", d) and MES_PRECIOS
    motivo = str(f.get("Por qué es buena") or f.get("Por qué la recomiendas") or "").strip()
    # Dos condiciones que solo tienen algunas tarifas. La web no ofrece la tarifa a quien pasa del máximo, y dice que el descuento se acaba
    raras = {c: num(f[k], f"{d}, {n}", lo, hi) for c, k, n, lo, hi in (("maximo", "Máximo anual", "máximo anual", 100, 5e6), ("descuento", "Descuento en potencia el primer año", "descuento", 1, 100)) if f.get(k) not in (None, "")}
    return dict(compania=limpio(f["Compañía"]), tarifa=limpio(f["Tarifa"]), duracion=0 if mp else num(f["Duración del precio"], d + ", duración", 1, 120),
        permanencia=num(f["Permanencia"], d + ", permanencia", 0, 60), factura=fac, hasta=fecha(f["Válida hasta"], d), comentario=str(f["Comentario"] or "").strip(),
        **raras,
        **(dict(variable=True, cambia="mensual", mesPrecio=mp) if mp else {}), **(dict(mes=True) if mes else {}), **(dict(recomendada=True) if dest else {}), **(dict(motivo=motivo) if mes or dest else {}))

def luz(d, f, potencias, periodos):
    t, varios = str(f["Tipo de precio"] or "").strip(), f"{periodos} periodos"
    if t not in ("24 horas", varios): err.append(f"{d}: Tipo de precio no válido")
    n = periodos if t == varios else 1
    if n == 1 and any(f[f"Consumo P{i}"] not in (None, "", f["Consumo P1"]) for i in range(2, periodos + 1)): err.append(f"{d}: es de 24 horas pero tiene otro precio en P2 o siguientes")
    c = [num(f[f"Consumo P{i}"], f"{d}, consumo P{i}", .01, 1) for i in range(1, n + 1)]
    return comun(d, f) | dict(potencia=[num(f[f"Potencia P{i}"], f"{d}, potencia P{i}", 0, .5) for i in range(1, potencias + 1)], consumo=c * 6 if periodos == 6 and n == 1 else c)

def gas(d, f, peajes, tope):
    p = str(f["Peaje"] or "").strip()
    if p not in peajes: err.append(f"{d}: Peaje no válido")
    viejo = "Coste fijo P1" in f
    return comun(d, f) | dict(peaje=p, fijo=num(f["Coste fijo P1" if viejo else "Coste fijo"], d + ", coste fijo", 0, tope), consumo=num(f["Consumo P1" if viejo else "Consumo"], d + ", consumo", .01, 1))

wb = load_workbook(sys.argv[1], data_only=True); nueva = es_nueva(wb); hojas = lee(wb)
RL = [f"RL.{i}" for i in range(1, 6)] if nueva else ["RL.1", "RL.2", "RL.3"]
# Un término fijo de hogar por encima de 60 €/mes suele ser un precio anual puesto por error. En RL.4 y RL.5 es normal.
tope = lambda f: {"RL.4": 1000, "RL.5": 5000}.get(str(f["Peaje"] or "").strip(), 60)
LECTOR = {"Luz hogar": lambda d, f: luz(d, f, 2, 3), "Luz negocio 2.0TD": lambda d, f: luz(d, f, 2, 3), "Luz negocio 3.0TD": lambda d, f: luz(d, f, 6, 6), "Luz negocio 6.1TD": lambda d, f: luz(d, f, 6, 6),
    "Gas hogar": lambda d, f: gas(d, f, RL, tope(f)), "Gas negocio": lambda d, f: gas(d, f, RL, tope(f))}
CLAVE = {"Luz hogar": "luz", "Gas hogar": "gas", "Luz negocio 2.0TD": "negocio.luz2", "Luz negocio 3.0TD": "negocio.luz3", "Luz negocio 6.1TD": "negocio.luz6", "Gas negocio": "negocio.gas"}
CLASE = {"Luz hogar": "hogar-luz", "Gas hogar": "hogar-gas", "Luz negocio 2.0TD": "negocio-luz2", "Luz negocio 3.0TD": "negocio-luz3", "Luz negocio 6.1TD": "negocio-luz6", "Gas negocio": "negocio-gas"} # como clase() en web/panel/estudio.js
comisiones = {}
listas, meses, catalogo, avisos, HOY = {}, {}, {}, [], dt.date.today().isoformat()
for h, filas in hojas.items():
    listas[h], vistas = [], {}
    for d, f in filas:
        o = LECTOR[h](d, f); k = (slug(o), o.get("peaje"))
        disp = str(f.get("Disponible") or "").strip().lower()
        if disp not in ("", "no", *SI): err.append(f"{d}: Disponible debe ser Sí o No")
        baja = "No disponible" if disp == "no" else "Vencida" if o["hasta"] and o["hasta"] < HOY else None
        if baja:
            # Se guarda, pero no se ofrece
            perdidas = [n for n, x in (("oferta del mes", "mes"), ("recomendada", "recomendada")) if o.pop(x, None)]
            if perdidas: avisos.append(f"{d}: {o['compania']} {o['tarifa']} estaba marcada como {' y '.join(perdidas)}, pero ya no se ofrece. Falta elegir otra")
        else: listas[h].append(o)
        catalogo[":".join(filter(None, (CLAVE[h], *k)))] = dict(datos=o, baja=baja, visto=HOY)
        if k in vistas: err.append(f"{d}: repite la tarifa de {vistas[k]}")
        vistas[k] = d
        # Internas: no van dentro de la tarifa, para que no puedan acabar en la web
        com = {c: num(f[n], f"{d}, {n.lower()}", 0, tope_c) for c, n, tope_c in (("fijo", "Comisión por contrato", 20000), ("mwh", "Comisión por consumo", 200)) if f.get(n) not in (None, "")}
        if com and not baja: comisiones[":".join(filter(None, (CLASE[h], *k)))] = com
        m = f.get("Meses antes de avisar")
        if m not in (None, ""):
            m = num(m, d + ", meses antes de avisar", 0, 36); id = f"{CLAVE[h]}:{slug(o)}"
            if m is not None and m != int(m): err.append(f"{d}: Meses antes de avisar debe ser un número entero")
            elif m is not None and meses.setdefault(id, int(m)) != int(m): err.append(f"{d}: la misma tarifa tiene otros Meses antes de avisar en otro peaje")

# En gas basta con marcar una fila: vale para todos los peajes de esa tarifa
for l in listas.values():
    dest = {slug(o): o["motivo"] for o in l if "recomendada" in o}
    for o in l:
        if slug(o) in dest: o.update(recomendada=True, motivo=o.get("motivo") or dest[slug(o)])

hogar = listas["Luz hogar"] + listas["Gas hogar"]
if not hogar: err.append("No hay ninguna tarifa de hogar: la web se quedaría vacía")
if sum("mes" in o for o in hogar) > 1: err.append("Hay más de una oferta del mes. Deja Sí en una sola fila")
for quien, es, n in (("hogar", False, MAX_HOGAR), ("negocio", True, MAX_NEGOCIO)):
    # Una tarifa de gas con varios peajes cuenta como una
    x = len({(h, slug(o)) for h, l in listas.items() if ("negocio" in h) == es for o in l if "recomendada" in o})
    if x > n: err.append(f"Hay {x} tarifas recomendadas de {quien}. El máximo es {n}")
if len(sys.argv) < 4 and (meses or comisiones or any(l for h, l in listas.items() if "negocio" in h)): err.append("Hay tarifas de negocio, comisiones o Meses antes de avisar. Indica dónde guardarlos, en la carpeta privado/")
publico, privado = os.path.abspath(sys.argv[2]), os.path.abspath(sys.argv[3]) if len(sys.argv) > 3 else None
if privado and "privado" not in privado.split(os.sep): err.append("El tercer archivo debe ir en la carpeta privado/")
if err: sys.exit("No se ha actualizado nada:\n" + "\n".join(err))

# Si hay un vídeo de la oferta junto a la web, se enlaza solo
video = "oferta-mes.mp4" if os.path.exists(os.path.join(os.path.dirname(publico), "oferta-mes.mp4")) else None
# Los textos escritos a mano no se publican: la web explica cada tarifa con sus propios datos. Solo sale el motivo de la oferta del mes.
textos = 0
for l in listas.values():
    for o in l:
        if o["comentario"]: textos += 1; o["comentario"] = ""
        if "mes" not in o and o.pop("motivo", ""): textos += 1
if textos: avisos.append(f"{textos} textos de Comentario y Por qué es buena no se publican. La web escribe los motivos con los datos de cada tarifa")

# Las recomendadas van aparte. De negocio llevan su peaje. El comparador usa 2.0TD y 3.0TD; en 6.1TD y gas de negocio la web lleva a pedir el estudio y sus tarifas se quedan en privado/
marcadas = {k: list(dict.fromkeys(slug(o) for o in listas[h] if o.get("recomendada") and "mes" not in o)) for h, k in (("Luz hogar", "luz"), ("Gas hogar", "gas"))}
negocio = [{k: v for k, v in o.items() if k not in ("recomendada", "motivo")} | (dict(energia="gas") if h == "Gas negocio" else dict(energia="luz", peaje=h.split()[-1])) for h, l in listas.items() if "negocio" in h for o in l if o.get("recomendada")]
if nueva:
    for quien, x, n in (("hogar", sum(map(len, marcadas.values())), MAX_HOGAR), ("negocio", len({(o["peaje"] if o["energia"] == "luz" else "gas", slug(o)) for o in negocio}), MAX_NEGOCIO)):
        if x < n: avisos.append(f"En la web saldrán {x} ofertas destacadas de {quien}, de {n} posibles")
sin = lambda l: [{k: v for k, v in o.items() if k != "recomendada"} for o in l]
t = dict(video=video, actualizado=dt.date.today().isoformat(), ejemplo=False, luz=sin(listas["Luz hogar"]), gas=sin(listas["Gas hogar"]), destacadas=marcadas, destacadasNegocio=negocio,
    negocio={c: [{k: v for k, v in o.items() if k not in ("recomendada", "motivo")} for o in listas[h]] for c, h in (("luz2", "Luz negocio 2.0TD"), ("luz3", "Luz negocio 3.0TD"))} if nueva else {})
panel = dict(actualizado=t["actualizado"], luz=listas["Luz hogar"], gas=listas["Gas hogar"])
# Lo que ya no viene en la hoja no se pierde: se queda en el catálogo, sin ofrecerse
if privado and nueva:
    guarda = os.path.join(os.path.dirname(privado), "catalogo.json")
    viejo = json.load(open(guarda)) if os.path.exists(guarda) else dict(tarifas={}, mesesAntesDeAvisar={})
    for k, x in viejo["tarifas"].items():
        if k in catalogo:
            if x["baja"] and catalogo[k]["baja"]: catalogo[k]["bajaDesde"] = x.get("bajaDesde", HOY)
            continue
        if not x["baja"]: avisos.append(f"{x['datos']['compania']} {x['datos']['tarifa']} ({k}) ya no está en la hoja y no se marcó como No disponible. Se guardan sus datos y deja de ofrecerse. ¿Es correcto?")
        catalogo[k] = x | dict(baja="Ya no está en la hoja", bajaDesde=x.get("bajaDesde", HOY))
    for x in catalogo.values():
        if x["baja"]: x.setdefault("bajaDesde", HOY)
    # Si una celda de meses se vacía en una tarifa que sigue en la hoja, manda la hoja
    en_hoja = {f"{CLAVE[h]}:{slug(x)}" for h, filas in hojas.items() for x in (comun(d, f) for d, f in filas)}
    meses = {k: v for k, v in viejo["mesesAntesDeAvisar"].items() if k not in en_hoja} | meses
if nueva: panel["negocio"] = dict(luz2=listas["Luz negocio 2.0TD"], luz3=listas["Luz negocio 3.0TD"], luz6=listas["Luz negocio 6.1TD"], gas=listas["Gas negocio"])
json.dump(t, open(publico, "w"), ensure_ascii=False, indent=1)
if privado and nueva:
    os.makedirs(os.path.dirname(privado), exist_ok=True)
    json.dump(dict(actualizado=t["actualizado"], mesesAntesDeAvisar=meses), open(privado, "w"), ensure_ascii=False, indent=1)
    json.dump(dict(tarifas=catalogo, mesesAntesDeAvisar=meses), open(guarda, "w"), ensure_ascii=False, indent=1)
    json.dump(panel, open(os.path.join(os.path.dirname(privado), "tarifas-panel.json"), "w"), ensure_ascii=False, indent=1)
    json.dump(dict(actualizado=t["actualizado"], lista=comisiones), open(os.path.join(os.path.dirname(privado), "comisiones.json"), "w"), ensure_ascii=False, indent=1)
    ofrecidas = sum(map(len, listas.values()))
    if comisiones and len(comisiones) < ofrecidas: avisos.append(f"{ofrecidas - len(comisiones)} de {ofrecidas} tarifas no tienen comisión")
print(", ".join(f"{h}: {len(l)}" for h, l in listas.items()))
for a in avisos: print("AVISO:", a)
