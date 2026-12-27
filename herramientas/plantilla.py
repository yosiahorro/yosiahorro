"""Crea la plantilla mensual de precios, con filas de ejemplo ficticias."""
import sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.utils import get_column_letter as L
LUZ = ["Compañía","Tarifa","Tipo de precio","Potencia P1 (€/kW día)","Potencia P2 (€/kW día)","Consumo P1 (€/kWh)","Consumo P2 (€/kWh)","Consumo P3 (€/kWh)","Duración del precio (meses)","Permanencia (meses)","Factura","Válida hasta","Comentario","Oferta del mes","Por qué la recomiendas"]
GAS = ["Compañía","Tarifa","Peaje","Coste fijo P1 (€/mes)","Consumo P1 (€/kWh)","Duración del precio (meses)","Permanencia (meses)","Factura","Válida hasta","Comentario","Oferta del mes","Por qué la recomiendas"]
E, P, A = "Electrónica", "Papel", "Electrónica o papel"
FL = [["Ejemplo Norte","Única 24 h","24 horas",.105,.055,.129,None,None,12,0,E,None,None,"Sí","Cuesta lo mismo a cualquier hora, sin estar pendiente del reloj."],
 ["Ejemplo Sur","Tres horarios","3 periodos",.09,.045,.189,.128,.092,12,0,A,None,None],
 ["Ejemplo Este","Fija 24 meses","24 horas",.098,.098,.119,None,None,24,12,E,None,None],
 ["Ejemplo Oeste","Tranquila","24 horas",.12,.08,.152,None,None,36,0,P,None,None]]
FG = [["Ejemplo Norte","Gas hogar","RL.1",4.9,.071,12,0,E,None,None],["Ejemplo Norte","Gas hogar","RL.2",8.9,.068,12,0,E,None,None],["Ejemplo Norte","Gas hogar","RL.3",19.5,.066,12,0,E,None,None],
 ["Ejemplo Sur","Gas fijo","RL.1",5.6,.066,24,12,A,None,None],["Ejemplo Sur","Gas fijo","RL.2",9.8,.063,24,12,A,None,None],["Ejemplo Sur","Gas fijo","RL.3",21,.061,24,12,A,None,None],
 ["Ejemplo Este","Gas tranquilo","RL.1",5.2,.084,12,0,P,None,None],["Ejemplo Este","Gas tranquilo","RL.2",9.4,.081,12,0,P,None,None]]
wb = Workbook(); w = wb.active; w.title = "Instrucciones"
for r in ["Precios de YoSíAhorro","","1. Escribe una fila por tarifa en las hojas Luz y Gas. Borra las filas de ejemplo.","2. Pon todos los precios SIN impuestos y con las unidades del encabezado.",
 "3. Si el precio es de 24 horas, rellena solo Consumo P1 y deja P2 y P3 vacíos.","4. En Permanencia escribe 0 si no hay.","5. En Gas, añade una fila por cada peaje (RL.1, RL.2, RL.3) que ofrezca la tarifa.",
 "6. Válida hasta es opcional. Pasada esa fecha, la oferta deja de salir en la web.","7. Escribe Sí en Oferta del mes en una sola fila, de luz o de gas. Es la que sale en el aviso de la web.","8. Guarda el archivo y adjúntalo en el chat del proyecto.","",
 "Peajes de gas por consumo anual: RL.1 hasta 5.000 kWh, RL.2 de 5.001 a 15.000 kWh, RL.3 de 15.001 a 50.000 kWh.",
 "Para pasar potencia de €/kW al año a €/kW día, divide entre 365. De €/kW al mes, multiplica por 12 y divide entre 365."]: w.append([r])
w.column_dimensions["A"].width = 110; w["A1"].font = Font(bold=True, size=18, color="06402A")
for r in w["A3:A13"]: r[0].alignment = Alignment(wrap_text=True)
def hoja(n, cab, filas, listas, fmt):
    s = wb.create_sheet(n); s.append(cab)
    for f in filas: s.append(f)
    for c in s[1]:
        c.font = Font(bold=True, color="FFFFFF"); c.fill = PatternFill("solid", fgColor="06402A"); c.alignment = Alignment(wrap_text=True, vertical="center")
    s.row_dimensions[1].height = 48; s.freeze_panes = "C2"
    for i, h in enumerate(cab, 1):
        s.column_dimensions[L(i)].width = 44 if h.startswith("Por qué") else 30 if h == "Comentario" else 19
        if h in listas:
            v = DataValidation(type="list", formula1='"' + ",".join(listas[h]) + '"', allow_blank=True, showErrorMessage=True); s.add_data_validation(v); v.add(f"{L(i)}2:{L(i)}200")
        for r in range(2, 201):
            if "€" in h: s.cell(r, i).number_format = fmt
            if h == "Válida hasta": s.cell(r, i).number_format = "dd/mm/yyyy"
    for r in s.iter_rows(min_row=2, max_row=1 + len(filas)):
        for c in r: c.font = Font(italic=True, color="7A7A7A")
hoja("Luz", LUZ, FL, {"Tipo de precio":["24 horas","3 periodos"],"Factura":[E,P,A],"Oferta del mes":["Sí"]}, "0.000000")
hoja("Gas", GAS, FG, {"Peaje":["RL.1","RL.2","RL.3"],"Factura":[E,P,A],"Oferta del mes":["Sí"]}, "0.000000")
wb.save(sys.argv[1])
