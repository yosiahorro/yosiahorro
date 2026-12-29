// De un código postal a su provincia: la dicen las dos primeras cifras
const PROVINCIAS = "Álava,Albacete,Alicante,Almería,Ávila,Badajoz,Baleares,Barcelona,Burgos,Cáceres,Cádiz,Castellón,Ciudad Real,Córdoba,A Coruña,Cuenca,Girona,Granada,Guadalajara,Gipuzkoa,Huelva,Huesca,Jaén,León,Lleida,La Rioja,Lugo,Madrid,Málaga,Murcia,Navarra,Ourense,Asturias,Palencia,Las Palmas,Pontevedra,Salamanca,Santa Cruz de Tenerife,Cantabria,Segovia,Sevilla,Soria,Tarragona,Teruel,Toledo,Valencia,Valladolid,Bizkaia,Zamora,Zaragoza,Ceuta,Melilla".split(",");
export const cpValido = v => /^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/.test(v);
export const provincia = cp => PROVINCIAS[Number(String(cp).slice(0, 2)) - 1] || "";
// De una solicitud: el suministro si es un contrato y, si no, el código postal que se pide en llamadas y estudios
export function lugarDe(d) {
  const s = d.suministro ?? d.suministros?.[0].suministro, cp = s?.cp || d.cp || "", municipio = s?.municipio || "";
  return cp ? { cp, texto: [cp, [municipio, provincia(cp)].filter((x, i, l) => x && l.indexOf(x) === i).join(", ")].join(" ") } : null;
}
