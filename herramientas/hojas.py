"""Lee las hojas de precios, de la plantilla nueva o de la antigua, sin las filas de ejemplo."""
ANTIGUA = {"Luz": "Luz hogar", "Gas": "Gas hogar"}
NUEVA = ["Luz hogar", "Gas hogar", "Luz negocio 2.0TD", "Luz negocio 3.0TD", "Luz negocio 6.1TD", "Gas negocio"]

def es_nueva(wb): return NUEVA[0] in wb.sheetnames

def lee(wb):
    """{hoja nueva: [(dónde está, {encabezado sin unidades: valor})]}"""
    r = {h: [] for h in NUEVA}
    for real, nombre in ({h: h for h in NUEVA} if es_nueva(wb) else ANTIGUA).items():
        if real not in wb.sheetnames: raise SystemExit(f"No se ha actualizado nada:\nFalta la hoja {real}")
        s = wb[real]; cab = [str(c.value or "").split(" (")[0].strip() for c in s[1]]
        filas = [(f"{real}, fila {i}", dict(zip(cab, f))) for i, f in enumerate(s.iter_rows(min_row=2, values_only=True), 2) if any(str(v or "").strip() or v == 0 for v in f)]
        r[nombre] = [(d, f) for d, f in filas if not str(f.get("Compañía") or "").startswith("Ejemplo")]
    return r
