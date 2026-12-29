"""Crea la plantilla mensual de precios.
Uso: python3 plantilla.py salida.xlsx [precios-anteriores.xlsx]
Con el segundo archivo, copia las tarifas reales que ya hubiera en él. Las celdas vacías se quedan vacías."""
import sys
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import FormulaRule
from openpyxl.utils import get_column_letter as L

FILAS = 500
P6 = range(1, 7)
FIN = ["Duración del precio (meses)", "Permanencia (meses)", "Factura", "Válida hasta", "Disponible", "Comentario", "Recomendada"]
VAR = ["Precio variable"]
RARAS = ["Máximo anual (kWh)", "Descuento en potencia el primer año (%)"]
MES = ["Oferta del mes", "Por qué es buena"]
INT = ["Meses antes de avisar (interno)", "Comisión por contrato (€, interno)", "Comisión por consumo (€/MWh al año, interno)"]
LUZ = ["Compañía", "Tarifa", "Tipo de precio", "Potencia P1 (€/kW día)", "Potencia P2 (€/kW día)", "Consumo P1 (€/kWh)", "Consumo P2 (€/kWh)", "Consumo P3 (€/kWh)"]
LUZ6 = ["Compañía", "Tarifa", "Tipo de precio"] + [f"Potencia P{i} (€/kW día)" for i in P6] + [f"Consumo P{i} (€/kWh)" for i in P6]
GAS = ["Compañía", "Tarifa", "Peaje", "Coste fijo (€/mes)", "Consumo (€/kWh)"]
HOJAS = {
    "Luz hogar": LUZ + VAR + FIN + MES + RARAS + INT,
    "Gas hogar": GAS + VAR + FIN + MES + RARAS + INT,
    "Luz negocio 2.0TD": LUZ + VAR + FIN + MES[1:] + RARAS + INT,
    "Luz negocio 3.0TD": LUZ6 + VAR + FIN + MES[1:] + RARAS + INT,
    "Luz negocio 6.1TD": LUZ6 + VAR + FIN + MES[1:] + RARAS + INT,
    "Gas negocio": GAS + VAR + FIN + MES[1:] + RARAS + INT,
}
LISTAS = {"Peaje": [f"RL.{i}" for i in range(1, 6)], "Factura": ["Electrónica", "Papel", "Electrónica o papel"], "Recomendada": ["Sí"], "Oferta del mes": ["Sí"], "Disponible": ["Sí", "No"], "Precio variable": ["Sí", "No"]}
AYUDA = {
    "Consumo P1": "Si el precio es de 24 horas, rellena solo esta y deja vacíos los demás periodos.",
    "Válida hasta": "Opcional. Con formato dd/mm/aaaa. Pasada esa fecha, la oferta deja de salir.",
    "Disponible": "Pon No cuando la compañía retire la oferta, y no borres la fila. Deja de ofrecerse, pero guardamos sus datos y sus meses. Vacía cuenta como Sí.",
    "Precio variable": "Pon Sí si el precio cambia cada mes según el mercado. Vacía cuenta como No.",
    "Máximo anual": "Solo si la compañía pone un tope de consumo al año. A quien pase de él no se le ofrece.",
    "Descuento en potencia el primer año": "Solo si el precio de potencia lleva un descuento que se acaba al año. La web lo avisa.",
    "Permanencia": "Escribe 0 si no hay.",
    "Recomendada": "Hasta 4 en total entre luz y gas de hogar, y hasta 2 en total entre todo lo de negocio. En gas, márcala en una sola fila de cada tarifa.",
    "Oferta del mes": "Solo una en todo el archivo. Es la del aviso de la web.",
    "Por qué es buena": "Una frase corta. Se ve en la web.",
    "Meses antes de avisar": "Dato interno, no se ve en la web. Meses que esperamos tras el contrato antes de avisar al cliente de otra oferta. Vacío: sin espera.",
    "Comisión por contrato": "Dato interno, no sale en la web ni en los estudios. Lo que te pagan por cada contrato, entero. Lo que cobra cada comercial se calcula solo.",
    "Comisión por consumo": "Dato interno. Si te pagan según lo que gasta el cliente: euros por cada MWh al año. Se suma a la comisión por contrato.",
}
LIMITES = {"Máximo anual": (100, 5000000), "Descuento en potencia": (1, 100), "Potencia": (0, .5), "Consumo": (.01, 1), "Duración del precio": (1, 120), "Permanencia": (0, 60), "Meses antes de avisar": (0, 36), "Comisión por contrato": (0, 20000), "Comisión por consumo": (0, 200)}
VERDE, NOCHE, CLARO = "1FE082", "06402A", "E3FBEE"
F = lambda **k: Font(name="Arial", **{"size": 11, **k})
fino = Side(style="thin", color="CFE0D7")

wb = Workbook()
w = wb.active
w.title = "Instrucciones"

def texto(f, t, **k):
    w.cell(f, 1, t).font = F(**k)
    w.cell(f, 1).alignment = Alignment(wrap_text=True, vertical="top")
    w.merge_cells(start_row=f, start_column=1, end_row=f, end_column=5)
    if len(t) > 95: w.row_dimensions[f].height = 31

def cabecera(f, celdas):
    for i, t in enumerate(celdas, 1):
        c = w.cell(f, i, t); c.font = F(bold=True, color="FFFFFF"); c.fill = PatternFill("solid", fgColor=NOCHE); c.alignment = Alignment(wrap_text=True, vertical="center")

for a, n in zip("ABCDE", (30, 24, 24, 24, 24)): w.column_dimensions[a].width = n
texto(1, "Precios de YoSíAhorro", bold=True, size=18, color=NOCHE); w.row_dimensions[1].height = 30
for f, t in enumerate(["1. Escribe una fila por tarifa en la hoja que le toque. Si no tienes tarifas de un tipo, deja esa hoja vacía.",
    "2. Pon todos los precios SIN impuestos y en las unidades del encabezado.",
    "3. En gas, añade una fila por cada peaje que ofrezca la tarifa.",
    "4. Marca Recomendada en las que quieras enseñar primero: hasta 4 de hogar y hasta 2 de negocio.",
    "5. Las columnas en amarillo son solo para nosotros: no salen en la web ni las ve el cliente.",
    "6. Luz de negocio: 2.0TD hasta 15 kW, 3.0TD si pasa de 15 kW en algún periodo, 6.1TD en alta tensión hasta 30 kV.",
    "7. Si una oferta se retira, no borres la fila: pon No en Disponible. Así deja de ofrecerse, pero no perdemos sus datos.",
    "8. Si una tarifa cambia de precio cada mes, pon Sí en Precio variable y mándanos los precios nuevos cada mes.",
    "9. Guarda el archivo y adjúntalo en el chat del proyecto."], 3): texto(f, t)

hogar = [f"'{h}'" for h in ("Luz hogar", "Gas hogar")]; negocio = [f"'{h}'" for h in list(HOJAS)[2:]]
def cuenta(hojas, col):
    # Las que ya no están disponibles no cuentan
    def rango(h, c): x = L(HOJAS[h.strip("'")].index(c) + 1); return f"{h}!{x}2:{x}{FILAS}"
    return "=" + "+".join(f'COUNTIFS({rango(h, col)},"Sí",{rango(h, "Disponible")},"<>No")' for h in hojas)
texto(13, "Repaso rápido", bold=True, size=14, color=NOCHE); w.row_dimensions[13].height = 24
cabecera(14, ["", "Marcadas", "Máximo", "Resultado"])
for f, (n, x, tope) in enumerate([("Recomendadas de hogar", cuenta(hogar, "Recomendada"), 4), ("Recomendadas de negocio", cuenta(negocio, "Recomendada"), 2), ("Oferta del mes", cuenta(hogar, "Oferta del mes"), 1)], 15):
    for i, v in enumerate([n, x, tope, f'=IF(B{f}>C{f},"Sobran "&(B{f}-C{f}),"Bien")'], 1): w.cell(f, i, v).font = F()

texto(19, "Qué peaje de gas es", bold=True, size=14, color=NOCHE); w.row_dimensions[19].height = 24
cabecera(20, ["Peaje", "Consumo al año, más de (kWh)", "Hasta (kWh)"]); w.row_dimensions[20].height = 32
for f, (p, a, b) in enumerate([("RL.1", 0, 5000), ("RL.2", 5000, 15000), ("RL.3", 15000, 50000), ("RL.4", 50000, 300000), ("RL.5", 300000, 1500000)], 21):
    for i, v in enumerate([p, a, b], 1): w.cell(f, i, v).font = F(); w.cell(f, i).number_format = "#,##0"
texto(26, "Fuente: CNMC, BOE del 3 de junio de 2025 (BOE-A-2025-11064), prorrogado para el año de gas 2027 en el BOE del 5 de junio de 2026 (BOE-A-2026-12173).", size=10, color="4A6458")
texto(27, "Si el suministro tiene telemedida, el término fijo puede ir por capacidad contratada y no en €/mes. Ese caso no cabe en esta plantilla: dínoslo en el chat.", size=10, color="4A6458")

texto(29, "Pasar precios de potencia y de término fijo", bold=True, size=14, color=NOCHE); w.row_dimensions[29].height = 24
cabecera(30, ["Si lo tienes en", "Escribe aquí tu precio", "Cópialo así", "Unidad"])
for f, (n, x, u, fmt) in enumerate([("€/kW al año", '=IF(B31="","",B31/365)', "€/kW día", "0.000000"), ("€/kW al mes", '=IF(B32="","",B32*12/365)', "€/kW día", "0.000000"), ("Gas, €/día", '=IF(B33="","",B33*365/12)', "€/mes", "0.00"), ("Gas, €/año", '=IF(B34="","",B34/12)', "€/mes", "0.00")], 31):
    for i, v in enumerate([n, None, x, u], 1): w.cell(f, i, v).font = F(color="0000FF" if i == 2 else "000000")
    w.cell(f, 2).fill = PatternFill("solid", fgColor="FFFF99"); w.cell(f, 2).number_format = "General"; w.cell(f, 3).number_format = fmt
w.sheet_view.showGridLines = False
w.page_setup.fitToHeight = 0; w.sheet_properties.pageSetUpPr.fitToPage = True

for nombre, cab in HOJAS.items():
    s = wb.create_sheet(nombre)
    s.sheet_properties.tabColor = VERDE if "hogar" in nombre else NOCHE
    s.append(cab); s.row_dimensions[1].height = 50; s.freeze_panes = "C2"
    for i, h in enumerate(cab, 1):
        c, col, base = s.cell(1, i), L(i), h.split(" (")[0]
        interno = h in INT
        c.font = F(bold=True, color=NOCHE if interno else "FFFFFF"); c.fill = PatternFill("solid", fgColor="FFE27A" if interno else NOCHE); c.alignment = Alignment(wrap_text=True, vertical="center")
        s.column_dimensions[col].width = 42 if h == "Por qué es buena" else 28 if h == "Comentario" else 22 if h in ("Compañía", "Tarifa", "Factura") else 15
        rango, tope = f"{col}2:{col}{FILAS}", next((v for k, v in LIMITES.items() if base.startswith(k)), (0, 20000) if base == "Coste fijo" else None)
        lista = ["24 horas", "3 periodos" if "hogar" in nombre or "2.0TD" in nombre else "6 periodos"] if h == "Tipo de precio" else LISTAS.get(h)
        if lista: v = DataValidation(type="list", formula1='"' + ",".join(lista) + '"', allow_blank=True, error="Elige una opción de la lista.")
        elif tope: v = DataValidation(type="decimal", operator="between", formula1=str(tope[0]), formula2=str(tope[1]), allow_blank=True, error="Ese número está fuera de lo normal. Revisa las unidades del encabezado.")
        elif base in AYUDA: v = DataValidation(allow_blank=True)
        else: v = None
        if v:
            v.showErrorMessage = bool(lista or tope); v.errorTitle = "Revisa el dato"
            if base in AYUDA: v.prompt = AYUDA[base]; v.promptTitle = base[:32]; v.showInputMessage = True
            s.add_data_validation(v); v.add(rango)
        for r in range(2, FILAS + 1):
            x = s.cell(r, i); x.font = F(); x.border = Border(bottom=fino); x.alignment = Alignment(vertical="center")
            if "€" in h: x.number_format = "0.00" if "mes" in h or "Comisión" in h else "0.000000"
            if h == "Válida hasta": x.number_format = "dd/mm/yyyy"
    # Las retiradas se ven tachadas y en gris
    d = L(cab.index("Disponible") + 1)
    s.conditional_formatting.add(f"A2:{L(len(cab))}{FILAS}", FormulaRule(formula=[f'${d}2="No"'], font=Font(strike=True, color="8A9A92"), fill=PatternFill("solid", bgColor="EEF1EF")))
    # En 24 horas sobran los demás periodos: se ven en gris
    if "Tipo de precio" in cab:
        a, b = cab.index("Consumo P2 (€/kWh)") + 1, max(i for i, h in enumerate(cab, 1) if h.startswith("Consumo"))
        s.conditional_formatting.add(f"{L(a)}2:{L(b)}{FILAS}", FormulaRule(formula=['$C2="24 horas"'], fill=PatternFill("solid", bgColor="E4E9E6")))

if len(sys.argv) > 2:
    from hojas import lee
    IGUAL = {"Coste fijo P1": "Coste fijo", "Por qué la recomiendas": "Por qué es buena"}
    for nombre, filas in lee(load_workbook(sys.argv[2], data_only=True)).items():
        base = [h.split(" (")[0] for h in HOJAS[nombre]]
        for r, (_, f) in enumerate(filas, 2):
            for k, v in f.items():
                k = "Consumo" if k == "Consumo P1" and nombre.startswith("Gas") else IGUAL.get(k, k)
                if k in base and v not in (None, ""): wb[nombre].cell(r, base.index(k) + 1).value = v
wb.save(sys.argv[1])
