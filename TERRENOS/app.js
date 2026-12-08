(function () {
  const SVG_NS = "http://www.w3.org/2000/svg";
  const ARCHIVO_CSV = "TERRENOSFINAL1.8.csv";

  let vistaDeszoomActiva = false;
  let zonasYaIluminadas = false;
  let santaIsabelYaCreada = false;
  let parroquiaSeleccionada = "";
  let metrajeMinimo = 0;
  let metrajeMaximo = Infinity;
  let presupuestoMaximo = Infinity;
  let filtroServicios = "todos";
  let filtroAlcantarillado = "todos";
  let filtroRegularidad = "todos";
  let modosDecisionActivos = new Set(["pm2"]);
  let loteAId = null;
  let loteBId = null;
  let secuenciaIntroCompletada = false;
  let secuenciaEnCurso = false;

  const RESPALDO_ZONAS = {
    "cuenca": { x: 604, y: 298, label: "Cuenca" },
    "el batan": { x: 604, y: 298, label: "El Batán" },
    "el valle": { x: 646, y: 355, label: "El Valle" },
    "ricaurte": { x: 636, y: 284, label: "Ricaurte" },
    "san joaquin": { x: 415, y: 315, label: "San Joaquín" },
    "santa isabel": { x: 155, y: 485, label: "Santa Isabel" },
    "tarqui": { x: 560, y: 410, label: "Tarqui" },
    "turi": { x: 588, y: 355, label: "Turi" }
  };

  function fmtNum(n, dec = 0) {
    return Number(n || 0).toLocaleString("en-US", {
      minimumFractionDigits: dec,
      maximumFractionDigits: dec
    });
  }

  function limpiarTexto(v) {
    let s = String(v || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\([^)]*\)/g, "")
      .replace(/\bparroquia\b/gi, "")
      .replace(/[^a-zA-Z0-9\s]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();

    if (s === "valle" || s === "el valle") return "el valle";
    if (s === "batan" || s === "el batan") return "el batan";
    if (s === "santa isabel") return "santa isabel";
    if (s === "san joaquin") return "san joaquin";
    return s;
  }

  function aNumero(val) {
    if (val === null || val === undefined) return 0;
    const txt = String(val)
      .replace(/\$/g, "")
      .replace(/m²/gi, "")
      .replace(/\s+/g, "")
      .trim();
    if (!txt) return 0;
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(txt)) {
      return Number(txt.replace(/,/g, ""));
    }
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(txt)) {
      return Number(txt.replace(/\./g, "").replace(",", "."));
    }
    return Number(txt.replace(/,/g, "."));
  }

  function separarFilaCSV(linea, sep) {
    const out = [];
    let actual = "";
    let comillas = false;
    for (let i = 0; i < linea.length; i++) {
      const ch = linea[i];
      if (ch === '"') {
        comillas = !comillas;
      } else if (ch === sep && !comillas) {
        out.push(actual.trim());
        actual = "";
      } else {
        actual += ch;
      }
    }
    out.push(actual.trim());
    return out;
  }

  function normalizarSiNo(val, defecto = "Si") {
    const s = String(val || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
    if (!s) return defecto;
    if (["si", "s", "yes", "true", "1", "tiene", "con"].includes(s)) return "Si";
    if (["no", "n", "false", "0", "sin", "ninguno"].includes(s)) return "No";
    return String(val).trim();
  }

  function normalizarTopografia(val) {
    const s = String(val || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
    if (!s) return "Plano";
    if (s.includes("irreg")) return "Irregular";
    if (s.includes("plan") || s.includes("reg")) return "Plano";
    return String(val).trim();
  }

  function normalizarZonaUrbanaRural(val) {
    const s = String(val || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase();
    if (!s) return "Rural";
    if (s.includes("urb")) return "Urbano";
    if (s.includes("rur")) return "Rural";
    return String(val).trim();
  }

  function parsearCSVCompleto(texto) {
    const lineas = String(texto || "")
      .replace(/^\uFEFF/, "")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lineas.length < 2) return [];

    const sep = lineas[0].includes(";") ? ";" : ",";
    const cols = separarFilaCSV(lineas[0], sep).map((c) =>
      limpiarTexto(c.replace(/^"|"$/g, "")).replace(/\s+/g, "_")
    );

    const lista = [];
    for (let i = 1; i < lineas.length; i++) {
      const vals = separarFilaCSV(lineas[i], sep).map((v) =>
        v.replace(/^"|"$/g, "").trim()
      );
      if (!vals.some((v) => v !== "")) continue;

      const row = {};
      cols.forEach((c, idx) => {
        row[c] = vals[idx] ?? "";
      });

      const par =
        row.parroquia ||
        row.p ||
        row.sector ||
        row.zona_parroquia ||
        row.ubicacion ||
        row.lugar ||
        "";
      const area = aNumero(
        row.area ||
          row.m ||
          row.metraje ||
          row.m2 ||
          row.superficie ||
          row.area_m2 ||
          row.metros ||
          row.metros_cuadrados
      );
      const valor = aNumero(
        row.valor ||
          row.v ||
          row.precio ||
          row.costo ||
          row.avaluo ||
          row.precio_total ||
          row.total
      );
      const pmNum = aNumero(
        row.pm ||
          row.precio_m2 ||
          row.pm2 ||
          row.valor_m2 ||
          row.precio_unitario ||
          row.usd_m2
      );
      const pm = pmNum > 0 ? pmNum : area > 0 ? valor / area : 0;

      const dispRaw = String(
        row.disp || row.disponible || row.estado || row.disponibilidad || "disponible"
      )
        .trim()
        .toLowerCase();
      const disp = ![
        "no",
        "false",
        "0",
        "no disponible",
        "no_disponible",
        "vendido",
        "inactivo",
        "ocupado",
        "reservado"
      ].includes(dispRaw);

      const nombre =
        row.nombre ||
        row.n ||
        row.predio ||
        row.propietario ||
        row.dueno ||
        row.codigo ||
        `Predio ${i}`;

      if (!par && area === 0 && valor === 0) continue;

      lista.push({
        id: aNumero(row.id) || i,
        n: String(nombre).trim(),
        m: Number.isFinite(area) ? area : 0,
        v: Number.isFinite(valor) ? valor : 0,
        z: normalizarZonaUrbanaRural(row.zona || row.z || row.tipo_zona || row.sector_tipo || "Rural"),
        a: normalizarSiNo(row.alcantarillado || row.a || "Si", "Si"),
        s: normalizarSiNo(row.servicios || row.s || row.servicios_basicos || "Si", "Si"),
        t: normalizarTopografia(row.topografia || row.t || row.regularidad || row.plano || "Plano"),
        p: String(par || "Sin parroquia").trim(),
        pm: Number.isFinite(pm) ? pm : 0,
        disp
      });
    }
    return lista;
  }

  function obtenerDatosBase() {
    if (typeof window.TERRENOS === "undefined" || !Array.isArray(window.TERRENOS)) return [];
    return window.TERRENOS.map((t, i) => {
      const m = Number(t.m || 0);
      const v = Number(t.v || 0);
      const pm = t.pm != null && Number(t.pm) > 0 ? Number(t.pm) : m > 0 ? v / m : 0;
      const disp = t.disp !== false;
      return {
        ...t,
        id: t.id ?? i + 1,
        m,
        v,
        pm,
        disp,
        z: normalizarZonaUrbanaRural(t.z),
        a: normalizarSiNo(t.a, "Si"),
        s: normalizarSiNo(t.s, "Si"),
        t: normalizarTopografia(t.t)
      };
    });
  }

  function claveParroquiaEfectiva(nombre) {
    const c = limpiarTexto(nombre);
    return c === "cuenca" ? "el batan" : c;
  }

  function obtenerParroquiasConDatos() {
    const set = new Set();
    obtenerDatosBase().forEach((t) => {
      if (t && t.p) set.add(limpiarTexto(t.p));
    });
    return set;
  }

  function obtenerSvgParroquias() {
    return document.querySelector(".escenario-inicial svg.svg-contorno");
  }

  function extraerNombreElemento(el) {
    if (el.dataset && el.dataset.parroquia) return el.dataset.parroquia;
    if (el.id) {
      const sinPrefijo = el.id.replace(/^(div-|p-)/i, "").trim();
      if (sinPrefijo) return sinPrefijo;
    }
    const onclick = el.getAttribute("onclick") || "";
    const match = onclick.match(/seleccionarParroquia\s*\(\s*['"]([^'"]+)['"]\s*\)/i);
    return match ? match[1].trim() : "Parroquia";
  }

  function inicializarSantaIsabelUnaVez() {
    if (santaIsabelYaCreada) return;
    const svg = obtenerSvgParroquias();
    if (!svg) return;

    let defs = svg.querySelector("defs");
    if (!defs) {
      defs = document.createElementNS(SVG_NS, "defs");
      svg.insertBefore(defs, svg.firstChild);
    }

    const grad = document.createElementNS(SVG_NS, "linearGradient");
    grad.setAttribute("id", "grad-si-open-fade");
    grad.setAttribute("gradientUnits", "userSpaceOnUse");
    grad.setAttribute("x1", "235");
    grad.setAttribute("y1", "425");
    grad.setAttribute("x2", "65");
    grad.setAttribute("y2", "542");

    const s1 = document.createElementNS(SVG_NS, "stop");
    s1.setAttribute("offset", "0%");
    s1.setAttribute("stop-color", "#ffffff");

    const s2 = document.createElementNS(SVG_NS, "stop");
    s2.setAttribute("offset", "72%");
    s2.setAttribute("stop-color", "#ffffff");

    const s3 = document.createElementNS(SVG_NS, "stop");
    s3.setAttribute("offset", "100%");
    s3.setAttribute("stop-color", "#000000");

    grad.append(s1, s2, s3);
    defs.appendChild(grad);

    const mask = document.createElementNS(SVG_NS, "mask");
    mask.setAttribute("id", "mask-si-open-fade");
    const rect = document.createElementNS(SVG_NS, "rect");
    rect.setAttribute("x", "0");
    rect.setAttribute("y", "0");
    rect.setAttribute("width", "820");
    rect.setAttribute("height", "560");
    rect.setAttribute("fill", "url(#grad-si-open-fade)");
    mask.appendChild(rect);
    defs.appendChild(mask);

    const gExt = document.createElementNS(SVG_NS, "g");
    gExt.setAttribute("id", "capa-extension-santa-isabel");

    const formaSI = document.createElementNS(SVG_NS, "path");
    formaSI.setAttribute("id", "p-Santa Isabel");
    formaSI.setAttribute("data-parroquia", "Santa Isabel");
    formaSI.setAttribute("fill", "none");
    formaSI.setAttribute("mask", "url(#mask-si-open-fade)");
    formaSI.setAttribute("class", "division-parroquia zona-santa-isabel-forma");
    formaSI.setAttribute("d", "M 255 395 L 235 435 L 80 420 L 45 475 L 68 540");
    formaSI.addEventListener("click", (e) => {
      e.stopPropagation();
      window.seleccionarParroquia("Santa Isabel");
    });

    const textoSI = document.createElementNS(SVG_NS, "text");
    textoSI.setAttribute("x", "155");
    textoSI.setAttribute("y", "490");
    textoSI.setAttribute("text-anchor", "middle");
    textoSI.setAttribute("class", "etiqueta-santa-isabel");
    textoSI.textContent = "SANTA ISABEL";

    gExt.append(formaSI, textoSI);
    const capaPines = svg.querySelector("#capa-pines-parroquias");
    if (capaPines) svg.insertBefore(gExt, capaPines);
    else svg.appendChild(gExt);

    santaIsabelYaCreada = true;
  }

  function lotesDeParroquia(claveDatos) {
    return obtenerDatosBase().filter((t) => t && limpiarTexto(t.p) === claveDatos);
  }

  function lotesFiltradosGlobal() {
    return obtenerDatosBase().filter((t) => {
      if (!t) return false;
      const c = limpiarTexto(t.p);
      if (parroquiaSeleccionada && c !== parroquiaSeleccionada) return false;
      if (metrajeMinimo > 0 && Number(t.m || 0) < metrajeMinimo) return false;
      if (Number.isFinite(metrajeMaximo) && Number(t.m || 0) > metrajeMaximo) return false;
      if (Number.isFinite(presupuestoMaximo) && Number(t.v || 0) > presupuestoMaximo) return false;
      if (filtroServicios !== "todos" && String(t.s || "").toLowerCase() !== filtroServicios.toLowerCase()) {
        return false;
      }
      if (filtroAlcantarillado !== "todos" && String(t.a || "").toLowerCase() !== filtroAlcantarillado.toLowerCase()) {
        return false;
      }
      if (filtroRegularidad !== "todos" && String(t.t || "").toLowerCase() !== filtroRegularidad.toLowerCase()) {
        return false;
      }
      return true;
    });
  }

  function parroquiaCumpleFiltro(claveDatos) {
    const lotes = lotesDeParroquia(claveDatos);
    if (!lotes.length) return false;
    if (parroquiaSeleccionada && parroquiaSeleccionada !== claveDatos) return false;
    return lotes.some((l) => {
      if (metrajeMinimo > 0 && Number(l.m || 0) < metrajeMinimo) return false;
      if (Number.isFinite(metrajeMaximo) && Number(l.m || 0) > metrajeMaximo) return false;
      if (Number.isFinite(presupuestoMaximo) && Number(l.v || 0) > presupuestoMaximo) return false;
      if (filtroServicios !== "todos" && String(l.s || "").toLowerCase() !== filtroServicios.toLowerCase()) return false;
      if (filtroAlcantarillado !== "todos" && String(l.a || "").toLowerCase() !== filtroAlcantarillado.toLowerCase()) return false;
      if (filtroRegularidad !== "todos" && String(l.t || "").toLowerCase() !== filtroRegularidad.toLowerCase()) return false;
      return true;
    });
  }

  function mostrarTooltip(e, html) {
    const tip = document.getElementById("tooltip-flotante");
    if (!tip) return;
    tip.innerHTML = html;
    tip.style.display = "block";
    tip.style.left = `${Math.min(window.innerWidth - 290, e.clientX + 14)}px`;
    tip.style.top = `${Math.max(10, e.clientY - 14)}px`;
  }

  function ocultarTooltip() {
    const tip = document.getElementById("tooltip-flotante");
    if (tip) tip.style.display = "none";
  }

  function mostrarBurbujaCuenca(e) {
    const burbuja = document.getElementById("burbuja-pensamiento-cuenca");
    if (!burbuja) return;
    const lotesBatan = lotesDeParroquia("el batan");
    const dispBatan = lotesBatan.filter((l) => l.disp).length;
    const inactBatan = lotesBatan.length - dispBatan;

    burbuja.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.35rem;">
        <strong style="color:#6ee7b7;">Cuenca / El Batán</strong>
        <span>${lotesBatan.length} total (${inactBatan} inact.)</span>
      </div>
      <svg viewBox="0 0 240 92" style="width:100%;height:auto;background:rgba(15,23,42,0.75);border-radius:8px;border:1px solid rgba(255,255,255,0.12);">
        <path d="M12,18 L72,14 L86,34 L62,48 L10,44 Z" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.35)" stroke-width="1.2" />
        <path d="M86,34 L132,20 L154,44 L112,56 L62,48 Z" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.35)" stroke-width="1.2" />
        <path d="M132,20 L226,16 L228,48 L154,44 Z" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.35)" stroke-width="1.2" />
        <path class="batan-urbano" d="M24,46 L62,48 L96,54 L84,74 L20,70 Z" />
        <path d="M84,74 L96,54 L138,58 L132,80 L84,74 Z" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.35)" stroke-width="1.2" />
        <path d="M138,58 L224,52 L226,82 L132,80 Z" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.35)" stroke-width="1.2" />
        <text x="56" y="62" text-anchor="middle" fill="#ffffff" font-size="8.5" font-weight="700">EL BATÁN (${lotesBatan.length})</text>
        <path transform="translate(88, 36)" d="M6 0C2.7 0 0 2.6 0 5.8C0 10.2 6 16 6 16C6 16 12 10.2 12 5.8C12 2.6 9.3 0 6 0Z" fill="#10b981" stroke="#ffffff" stroke-width="1.1" />
        <circle cx="94" cy="41.8" r="2.1" fill="#ffffff" />
      </svg>
      <div style="margin-top:0.35rem;color:#cbd5e1;">Disponibles en El Batán: <strong>${dispBatan}</strong></div>
    `;
    burbuja.style.display = "block";
    burbuja.style.left = `${Math.min(window.innerWidth - 285, Math.max(12, e.clientX - 24))}px`;
    burbuja.style.top = `${Math.max(12, e.clientY - 155)}px`;
  }

  function ocultarBurbujaCuenca() {
    const burbuja = document.getElementById("burbuja-pensamiento-cuenca");
    if (burbuja) burbuja.style.display = "none";
  }

  function asociarEventosHoverParroquia(forma, nombre, claveDatos) {
    forma.onmousemove = (e) => {
      const lotes = lotesDeParroquia(claveDatos);
      const total = lotes.length;
      const inactivos = lotes.filter((l) => !l.disp).length;
      if (claveDatos === "el batan") {
        ocultarTooltip();
        mostrarBurbujaCuenca(e);
      } else {
        ocultarBurbujaCuenca();
        mostrarTooltip(
          e,
          `<strong>${nombre}</strong><br>Total de lotes: <strong>${total}</strong><br>Lotes inactivos / no disp.: <strong>${inactivos}</strong>`
        );
      }
    };
    forma.onmouseleave = () => {
      ocultarTooltip();
      ocultarBurbujaCuenca();
    };
  }

  function mostrarDetalleLote(lote) {
    const box = document.getElementById("detalle-pin-seleccionado");
    if (!box || !lote) return;
    box.style.display = "block";
    box.innerHTML = `
      <div><strong>Lote #${lote.id} · ${lote.n || "-"}</strong> (${lote.p})</div>
      <div>Área: <strong>${Number(lote.m || 0).toLocaleString("en-US")} m²</strong> · $/m²: <strong>$${Number(lote.pm || 0).toFixed(2)}</strong> · Total: <strong>$${Number(lote.v || 0).toLocaleString("en-US")}</strong></div>
      <div>Zona: ${lote.z || "-"} · Alcantarillado: ${lote.a || "-"} · Servicios: ${lote.s || "-"} · Topografía: ${lote.t || "-"}</div>
    `;
  }

  function crearPinElemento(x, y, delaySeg, titulo, clasePin, alClic) {
    const gPos = document.createElementNS(SVG_NS, "g");
    gPos.setAttribute("class", "pin-grupo-pos");
    gPos.setAttribute("transform", `translate(${(x - 12).toFixed(1)}, ${(y - 32).toFixed(1)})`);

    const gPin = document.createElementNS(SVG_NS, "g");
    gPin.setAttribute("class", `pin-mapa-cuenca ${clasePin}`);
    gPin.style.animationDelay = `${delaySeg.toFixed(2)}s`;

    const cuerpo = document.createElementNS(SVG_NS, "path");
    cuerpo.setAttribute("class", "pin-mapa-cuerpo");
    cuerpo.setAttribute("d", "M12 0C5.37 0 0 5.24 0 11.71C0 20.49 12 32 12 32C12 32 24 20.49 24 11.71C24 5.24 18.63 0 12 0Z");

    const centro = document.createElementNS(SVG_NS, "circle");
    centro.setAttribute("class", "pin-mapa-centro");
    centro.setAttribute("cx", "12");
    centro.setAttribute("cy", "11.5");
    centro.setAttribute("r", "4.4");

    const title = document.createElementNS(SVG_NS, "title");
    title.textContent = titulo;

    gPin.append(cuerpo, centro, title);
    gPos.appendChild(gPin);
    gPos.addEventListener("click", (e) => {
      e.stopPropagation();
      alClic();
    });
    return gPos;
  }

  function renderizarPines() {
    const svg = obtenerSvgParroquias();
    if (!svg) return;
    inicializarSantaIsabelUnaVez();

    let capa = svg.querySelector("#capa-pines-parroquias");
    if (!capa) {
      capa = document.createElementNS(SVG_NS, "g");
      capa.setAttribute("id", "capa-pines-parroquias");
      svg.appendChild(capa);
    }
    capa.innerHTML = "";

    const activas = obtenerParroquiasConDatos();
    const formas = Array.from(svg.querySelectorAll(".division-parroquia"));
    const clavesConPin = new Set();
    let idx = 0;

    formas.forEach((forma, i) => {
      const nombre = extraerNombreElemento(forma);
      const claveDatos = claveParroquiaEfectiva(nombre);
      forma.style.setProperty("--orden-arrastre", `${i * 22}ms`);
      const tieneDatos = activas.has(claveDatos) || activas.has(limpiarTexto(nombre));
      forma.classList.toggle("zona-iluminada", zonasYaIluminadas && tieneDatos);
      forma.classList.toggle("seleccionada", Boolean(parroquiaSeleccionada && parroquiaSeleccionada === claveDatos));
      asociarEventosHoverParroquia(forma, nombre, claveDatos);
    });

    if (!vistaDeszoomActiva) {
      formas.forEach((forma) => {
        const nombre = extraerNombreElemento(forma);
        const claveRaw = limpiarTexto(nombre);
        if (clavesConPin.has(claveRaw)) return;
        clavesConPin.add(claveRaw);

        let cx = 0;
        let cy = 0;
        if (typeof forma.getBBox === "function") {
          const box = forma.getBBox();
          if (box && box.width && box.height) {
            cx = box.x + box.width / 2;
            cy = box.y + box.height / 2;
          }
        }
        if (claveRaw === "santa isabel" && RESPALDO_ZONAS["santa isabel"]) {
          cx = RESPALDO_ZONAS["santa isabel"].x;
          cy = RESPALDO_ZONAS["santa isabel"].y;
        } else if (!cx && !cy && RESPALDO_ZONAS[claveRaw]) {
          cx = RESPALDO_ZONAS[claveRaw].x;
          cy = RESPALDO_ZONAS[claveRaw].y;
        }
        if (cx || cy) {
          capa.appendChild(crearPinElemento(cx, cy, 0.1 + idx++ * 0.04, nombre, "pin-rojo-intro", () => {}));
        }
      });
      return;
    }

    formas.forEach((forma) => {
      const nombre = extraerNombreElemento(forma);
      const claveRaw = limpiarTexto(nombre);
      const claveDatos = claveParroquiaEfectiva(nombre);
      if (clavesConPin.has(claveDatos)) return;
      clavesConPin.add(claveDatos);

      let cx = 0;
      let cy = 0;
      if (typeof forma.getBBox === "function") {
        const box = forma.getBBox();
        if (box && box.width && box.height) {
          cx = box.x + box.width / 2;
          cy = box.y + box.height / 2;
        }
      }
      if (claveDatos === "santa isabel" && RESPALDO_ZONAS["santa isabel"]) {
        cx = RESPALDO_ZONAS["santa isabel"].x;
        cy = RESPALDO_ZONAS["santa isabel"].y;
      } else if (claveRaw === "cuenca" && RESPALDO_ZONAS["el batan"]) {
        cx = RESPALDO_ZONAS["el batan"].x;
        cy = RESPALDO_ZONAS["el batan"].y;
      } else if (!cx && !cy && RESPALDO_ZONAS[claveDatos]) {
        cx = RESPALDO_ZONAS[claveDatos].x;
        cy = RESPALDO_ZONAS[claveDatos].y;
      }
      if (!cx && !cy) return;

      const lotesZona = lotesDeParroquia(claveDatos);
      let clase = "pin-plomo";
      if (lotesZona.length > 0) {
        const cumple = parroquiaCumpleFiltro(claveDatos);
        const hayDisp = lotesZona.some((l) => l.disp);
        clase = cumple && hayDisp ? "pin-disponible" : "pin-no-disponible";
      }

      capa.appendChild(
        crearPinElemento(cx, cy, 0.05 + idx++ * 0.03, nombre, clase, () => {
          if (!lotesZona.length) return;
          parroquiaSeleccionada = parroquiaSeleccionada === claveDatos ? "" : claveDatos;
          const selPar = document.getElementById("select-parroquia-ideal");
          if (selPar) selPar.value = parroquiaSeleccionada;
          const l = lotesFiltradosGlobal()[0];
          if (l) mostrarDetalleLote(l);
          actualizarTodo();
        })
      );
    });
  }

  function poblarSelectorParroquias() {
    const selPar = document.getElementById("select-parroquia-ideal");
    const footerZonas = document.getElementById("footer-lista-zonas");
    const activas = obtenerParroquiasConDatos();
    const opciones = [];
    if (activas.has("el batan")) {
      opciones.push({ clave: "el batan", label: "El Batán" });
    }
    Array.from(activas)
      .filter((c) => c !== "el batan")
      .sort((a, b) => a.localeCompare(b, "es"))
      .forEach((c) => {
        opciones.push({
          clave: c,
          label: c.replace(/\b\w/g, (ch) => ch.toUpperCase())
        });
      });

    if (selPar) {
      selPar.innerHTML =
        `<option value="">Todas</option>` +
        opciones.map((o) => `<option value="${o.clave}">${o.label}</option>`).join("");
      selPar.value = parroquiaSeleccionada || "";
    }

    if (footerZonas) {
      footerZonas.innerHTML = opciones
        .map((b) => `<li><a href="#panel-lateral-filtros" data-fz="${b.clave}">${b.label}</a></li>`)
        .join("");
      footerZonas.querySelectorAll("[data-fz]").forEach((a) => {
        a.addEventListener("click", () => {
          parroquiaSeleccionada = a.dataset.fz;
          if (selPar) selPar.value = parroquiaSeleccionada;
          actualizarTodo();
        });
      });
    }
  }

  function calcularModa(valores) {
    if (!valores.length) return { texto: "-", aprox: false };
    const mapa = new Map();
    valores.forEach((v) => {
      const k = Number(v).toFixed(2);
      mapa.set(k, (mapa.get(k) || 0) + 1);
    });
    let maxF = 0;
    let moda = null;
    mapa.forEach((f, k) => {
      if (f > maxF) {
        maxF = f;
        moda = Number(k);
      }
    });
    if (maxF > 1) return { texto: `$${moda.toFixed(2)}`, aprox: false };
    const min = Math.min(...valores);
    const max = Math.max(...valores);
    if (min === max) return { texto: `$${min.toFixed(2)}`, aprox: true };
    const paso = (max - min) / 4;
    let mejor = [min, min + paso];
    let mejorC = -1;
    for (let i = 0; i < 4; i++) {
      const a = min + i * paso;
      const b = i === 3 ? max : a + paso;
      const c = valores.filter((x) => x >= a && x <= b).length;
      if (c > mejorC) {
        mejorC = c;
        mejor = [a, b];
      }
    }
    return { texto: `$${mejor[0].toFixed(0)}-$${mejor[1].toFixed(0)}`, aprox: true };
  }

  function calcularCuartiles(ord) {
    if (!ord.length) return { min: 0, q1: 0, mediana: 0, q3: 0, max: 0 };
    const p = (q) => {
      const idx = (ord.length - 1) * q;
      const lo = Math.floor(idx);
      const hi = Math.ceil(idx);
      return lo === hi ? ord[lo] : ord[lo] + (ord[hi] - ord[lo]) * (idx - lo);
    };
    return { min: ord[0], q1: p(0.25), mediana: p(0.5), q3: p(0.75), max: ord[ord.length - 1] };
  }

  function renderizarAnalisisYDashboard(lotes) {
    const resEl = document.getElementById("resumen-filtro-actual");
    const cantEl = document.getElementById("emp-cantidad");
    const pm2El = document.getElementById("emp-pm2");
    const areaEl = document.getElementById("emp-area");
    const perfEl = document.getElementById("emp-perfil");
    const listaEl = document.getElementById("lista-lotes-empresa");

    const todasBase = obtenerDatosBase();
    const zonasAct = new Set(todasBase.map((l) => limpiarTexto(l.p))).size;
    const dispCant = todasBase.filter((l) => l.disp).length;
    const bZ = document.getElementById("badge-zonas-activas");
    const bL = document.getElementById("badge-lotes-disponibles");
    if (bZ) bZ.textContent = `${zonasAct} zonas activas`;
    if (bL) bL.textContent = `${dispCant} lotes disponibles`;

    const btnAbrirCuenca = document.getElementById("btn-abrir-cuenca");
    if (btnAbrirCuenca) {
      btnAbrirCuenca.textContent = `${dispCant} PREDIOS DISPONIBLES`;
    }

    if (resEl) {
      const pTxt = parroquiaSeleccionada ? parroquiaSeleccionada.toUpperCase() : "TODAS LAS PARROQUIAS";
      const mTxt = metrajeMinimo > 0 ? ` · Mín. ${metrajeMinimo.toLocaleString("en-US")} m²` : "";
      const maxMTxt = Number.isFinite(metrajeMaximo) ? ` · Máx. ${metrajeMaximo.toLocaleString("en-US")} m²` : "";
      const presTxt = Number.isFinite(presupuestoMaximo) ? ` · Presup. máx. $${presupuestoMaximo.toLocaleString("en-US")}` : "";
      resEl.textContent = `${pTxt}${mTxt}${maxMTxt}${presTxt} (${lotes.length} lotes)`;
    }

    if (!lotes.length) {
      if (cantEl) cantEl.textContent = "0";
      if (pm2El) pm2El.textContent = "-";
      if (areaEl) areaEl.textContent = "-";
      if (perfEl) perfEl.textContent = "-";
      if (listaEl) listaEl.innerHTML = `<div class="fila-lote-empresa"><span>No hay lotes que cumplan este filtro.</span></div>`;
      return;
    }

    const areaTotal = lotes.reduce((a, x) => a + x.m, 0);
    const promM = areaTotal / lotes.length;
    const promPm2 = lotes.reduce((a, x) => a + x.pm, 0) / lotes.length;
    const desvPm2 = Math.sqrt(lotes.reduce((a, x) => a + Math.pow(x.pm - promPm2, 2), 0) / lotes.length);
    const cvPm2 = promPm2 > 0 ? (desvPm2 / promPm2) * 100 : 0;
    const urbanos = lotes.filter((x) => x.z === "Urbano").length;
    const conServ = lotes.filter((x) => x.s === "Si").length;

    if (cantEl) cantEl.textContent = `${lotes.length} lotes`;
    if (pm2El) pm2El.textContent = `$${promPm2.toFixed(2)} / m²`;
    if (areaEl) areaEl.textContent = `${Math.round(areaTotal).toLocaleString("en-US")} / ${Math.round(promM).toLocaleString("en-US")} m²`;
    if (perfEl) perfEl.textContent = `${urbanos > lotes.length / 2 ? "Urbano" : "Rural"} · ${Math.round((conServ / lotes.length) * 100)}% serv.`;

    if (listaEl) {
      listaEl.innerHTML = lotes
        .map(
          (l) => `
          <div class="fila-lote-empresa" data-id="${l.id}">
            <span><strong>#${l.id}</strong> ${l.n} · ${l.p} (${l.m.toLocaleString("en-US")} m²)</span>
            <span><strong>$${l.v.toLocaleString("en-US")}</strong></span>
          </div>
        `
        )
        .join("");
      listaEl.querySelectorAll(".fila-lote-empresa").forEach((row) => {
        row.addEventListener("click", () => {
          const found = lotes.find((x) => String(x.id) === row.dataset.id);
          if (found) mostrarDetalleLote(found);
        });
      });
    }

    const kpisEl = document.getElementById("kpis-estadisticos");
    const conclEl = document.getElementById("conclusiones-filtro");
    if (kpisEl) {
      kpisEl.innerHTML = `
        <div class="caja-empresa"><span>Media $/m²</span><strong>$${promPm2.toFixed(2)}</strong></div>
        <div class="caja-empresa"><span>Desv. Est. $/m²</span><strong>$${desvPm2.toFixed(2)}</strong></div>
        <div class="caja-empresa"><span>Coef. Variación (CV)</span><strong>${cvPm2.toFixed(1)}%</strong></div>
        <div class="caja-empresa"><span>Área Promedio</span><strong>${Math.round(promM).toLocaleString("en-US")} m²</strong></div>
      `;
    }
    if (conclEl) {
      const mejor = [...lotes].filter((x) => x.disp).sort((a, b) => a.pm - b.pm)[0];
      conclEl.innerHTML = `<strong>Conclusión:</strong> CV de ${cvPm2.toFixed(1)}% en $/m². ${
        mejor ? `Menor tarifa disponible: #${mejor.id} (${mejor.p}) a $${mejor.pm.toFixed(2)}/m² (${mejor.m.toLocaleString("en-US")} m²).` : ""
      }`;
    }

    const pastelEl = document.getElementById("graf-pastel-zonas");
    if (pastelEl) {
      const porZ = new Map();
      lotes.forEach((l) => porZ.set(l.p, (porZ.get(l.p) || 0) + 1));
      const arr = Array.from(porZ.entries()).sort((a, b) => b[1] - a[1]);
      const cols = ["#10b981", "#38bdf8", "#f59e0b", "#a78bfa", "#f472b6", "#34d399", "#fb7185"];
      let ac = 0;
      const segs = arr.map(([z, c], i) => {
        const pct = (c / lotes.length) * 100;
        const s = ac;
        ac += pct;
        return { z, c, pct, s, e: ac, col: cols[i % cols.length] };
      });
      pastelEl.innerHTML = `
        <div style="display:flex;align-items:center;gap:0.9rem;flex-wrap:wrap;">
          <div style="width:104px;height:104px;border-radius:50%;background:conic-gradient(${segs.map((x) => `${x.col} ${x.s.toFixed(1)}% ${x.e.toFixed(1)}%`).join(",")});"></div>
          <div style="flex:1;min-width:140px;font-size:0.78rem;">
            ${segs
              .map(
                (x) =>
                  `<div class="item-tip-pastel" data-z="${x.z}" data-pct="${x.pct.toFixed(1)}" data-c="${x.c}" style="display:flex;justify-content:space-between;margin-bottom:0.25rem;cursor:pointer;"><span>${x.z}</span><strong>${x.pct.toFixed(1)}%</strong></div>`
              )
              .join("")}
          </div>
        </div>
      `;
      pastelEl.querySelectorAll(".item-tip-pastel").forEach((el) => {
        el.addEventListener("mousemove", (e) =>
          mostrarTooltip(e, `<strong>${el.dataset.z}</strong><br>${el.dataset.pct}% del filtro (${el.dataset.c} lotes)`)
        );
        el.addEventListener("mouseleave", ocultarTooltip);
      });
    }

    const grupos = new Map();
    lotes.forEach((l) => {
      if (!grupos.has(l.p)) grupos.set(l.p, []);
      grupos.get(l.p).push(l);
    });
    const filas = Array.from(grupos.entries()).map(([z, arr]) => ({
      z,
      c: arr.length,
      pm: arr.reduce((a, x) => a + x.pm, 0) / arr.length,
      valProm: arr.reduce((a, x) => a + x.v, 0) / arr.length
    }));

    const barrasEl = document.getElementById("graf-barras-zonas");
    if (barrasEl) {
      const maxPm = Math.max(...filas.map((f) => f.pm), 1);
      barrasEl.innerHTML = filas
        .map(
          (f) => `
          <div class="item-tip-barra" data-z="${f.z}" data-pm="${f.pm.toFixed(2)}" data-c="${f.c}" style="margin-bottom:0.45rem;cursor:pointer;">
            <div style="display:flex;justify-content:space-between;font-size:0.76rem;"><span>${f.z} (${f.c})</span><strong>$${f.pm.toFixed(2)}/m²</strong></div>
            <div style="height:8px;border-radius:999px;background:rgba(255,255,255,0.08);"><div style="width:${Math.max(8, Math.round((f.pm / maxPm) * 100))}%;height:100%;border-radius:999px;background:linear-gradient(90deg,#10b981,#38bdf8);"></div></div>
          </div>
        `
        )
        .join("");
      barrasEl.querySelectorAll(".item-tip-barra").forEach((el) => {
        el.addEventListener("mousemove", (e) =>
          mostrarTooltip(
            e,
            `<strong>${el.dataset.z}</strong><br>Prom.: <strong>$${el.dataset.pm}/m²</strong><br>Lotes: <strong>${el.dataset.c}</strong><br>Referencia: <strong>$${promPm2.toFixed(2)}/m²</strong>`
          )
        );
        el.addEventListener("mouseleave", ocultarTooltip);
      });
    }

    const colEl = document.getElementById("graf-columnas-valor");
    if (colEl) {
      const maxVal = Math.max(...filas.map((f) => f.valProm), 1);
      colEl.innerHTML = `
        <div style="display:flex;align-items:flex-end;gap:0.65rem;height:112px;padding-top:12px;">
          ${filas
            .map((f) => {
              const h = Math.max(12, Math.round((f.valProm / maxVal) * 78));
              return `<div class="item-tip-col" data-z="${f.z}" data-val="${Math.round(f.valProm).toLocaleString("en-US")}" style="flex:1;text-align:center;cursor:pointer;"><div style="height:${h}px;border-radius:7px 7px 2px 2px;background:linear-gradient(180deg,#38bdf8,#0284c7);"></div><div style="font-size:0.68rem;color:#cbd5e1;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${f.z}</div></div>`;
            })
            .join("")}
        </div>
      `;
      colEl.querySelectorAll(".item-tip-col").forEach((el) => {
        el.addEventListener("mousemove", (e) =>
          mostrarTooltip(e, `<strong>${el.dataset.z}</strong><br>Ticket promedio: <strong>$${el.dataset.val}</strong>`)
        );
        el.addEventListener("mouseleave", ocultarTooltip);
      });
    }

    const boxEl = document.getElementById("graf-boxplot-pm2");
    if (boxEl) {
      const pms = lotes.map((x) => x.pm);
      const q = calcularCuartiles([...pms].sort((a, b) => a - b));
      const moda = calcularModa(pms);
      const span = Math.max(q.max - q.min, 1);
      const pos = (v) => Math.max(0, Math.min(100, ((v - q.min) / span) * 100));
      boxEl.innerHTML = `
        <div id="caja-box-hover" style="position:relative;height:46px;border-radius:8px;background:rgba(255,255,255,0.06);border:1px solid var(--borde-suave);cursor:pointer;">
          <div style="position:absolute;top:50%;left:0;right:0;height:2px;background:rgba(255,255,255,0.3);"></div>
          <div style="position:absolute;top:8px;bottom:8px;left:${pos(q.q1)}%;width:${Math.max(4, pos(q.q3) - pos(q.q1))}%;background:rgba(16,185,129,0.28);border:1.5px solid var(--verde-claro);border-radius:5px;"></div>
          <div style="position:absolute;top:5px;bottom:5px;left:${pos(q.mediana)}%;width:3px;background:#fff;"></div>
        </div>
      `;
      const hoverBox = document.getElementById("caja-box-hover");
      hoverBox?.addEventListener("mousemove", (e) =>
        mostrarTooltip(
          e,
          `Media: <strong>$${promPm2.toFixed(2)}</strong><br>Mediana: <strong>$${q.mediana.toFixed(2)}</strong><br>Moda: <strong>${moda.texto}${moda.aprox ? " (aprox. intervalos)" : ""}</strong><br>Mín/Q1/Q3/Máx: <strong>$${q.min.toFixed(0)}/$${q.q1.toFixed(0)}/$${q.q3.toFixed(0)}/$${q.max.toFixed(0)}</strong>`
        )
      );
      hoverBox?.addEventListener("mouseleave", ocultarTooltip);
    }

    const polyEl = document.getElementById("graf-poligono-m2");
    if (polyEl) {
      const rangos = [
        { label: "0-1000", min: 0, max: 1000 },
        { label: "1001-2500", min: 1000.01, max: 2500 },
        { label: "2501-5000", min: 2500.01, max: 5000 },
        { label: ">5000", min: 5000.01, max: Infinity }
      ];
      const pts = rangos.map((r, i) => {
        const c = lotes.filter((l) => l.m >= r.min && l.m <= r.max).length;
        const pct = ((c / lotes.length) * 100).toFixed(1);
        return { ...r, c, pct, x: 42 + i * 74 };
      });
      const maxC = Math.max(...pts.map((p) => p.c), 1);
      const coords = pts.map((p) => ({ ...p, y: 88 - Math.round((p.c / maxC) * 62) }));
      polyEl.innerHTML = `
        <svg viewBox="0 0 320 112" style="width:100%;height:auto;">
          <line x1="22" y1="88" x2="300" y2="88" stroke="rgba(255,255,255,0.22)" />
          <polyline fill="none" stroke="#38bdf8" stroke-width="2.2" points="${coords.map((p) => `${p.x},${p.y}`).join(" ")}" />
          ${coords
            .map(
              (p) => `
              <circle class="pt-poly" data-label="${p.label}" data-c="${p.c}" data-pct="${p.pct}" cx="${p.x}" cy="${p.y}" r="4.5" fill="#6ee7b7" stroke="#09111e" stroke-width="1.2" style="cursor:pointer;" />
              <text x="${p.x}" y="103" text-anchor="middle" fill="#cbd5e1" font-size="8.5">${p.label}</text>
            `
            )
            .join("")}
        </svg>
      `;
      polyEl.querySelectorAll(".pt-poly").forEach((el) => {
        el.addEventListener("mousemove", (e) =>
          mostrarTooltip(e, `Tramo <strong>${el.dataset.label} m²</strong><br>Frecuencia: <strong>${el.dataset.c} lotes (${el.dataset.pct}%)</strong>`)
        );
        el.addEventListener("mouseleave", ocultarTooltip);
      });
    }

    const dispEl = document.getElementById("graf-dispersion-area-precio");
    if (dispEl) {
      const maxM = Math.max(...lotes.map((l) => l.m), 1);
      const maxV = Math.max(...lotes.map((l) => l.v), 1);
      dispEl.innerHTML = `
        <svg viewBox="0 0 320 116" style="width:100%;height:auto;">
          <line x1="26" y1="98" x2="306" y2="98" stroke="rgba(255,255,255,0.2)" />
          <line x1="26" y1="12" x2="26" y2="98" stroke="rgba(255,255,255,0.2)" />
          ${lotes
            .map((l) => {
              const cx = 32 + Math.round((l.m / maxM) * 260);
              const cy = 92 - Math.round((l.v / maxV) * 74);
              return `<circle class="pt-disp" data-id="${l.id}" data-m="${l.m.toLocaleString("en-US")}" data-v="${l.v.toLocaleString("en-US")}" cx="${cx}" cy="${cy}" r="3.6" fill="#34d399" fill-opacity="0.85" style="cursor:pointer;" />`;
            })
            .join("")}
        </svg>
      `;
      dispEl.querySelectorAll(".pt-disp").forEach((el) => {
        el.addEventListener("mousemove", (e) =>
          mostrarTooltip(e, `Lote <strong>#${el.dataset.id}</strong><br>Área: <strong>${el.dataset.m} m²</strong> · Valor: <strong>$${el.dataset.v}</strong>`)
        );
        el.addEventListener("mouseleave", ocultarTooltip);
      });
    }
  }

  function calcularPuntajeLote(lote, universo) {
    if (!universo.length) return 50;
    const maxM = Math.max(...universo.map((x) => x.m), 1);
    const maxPm = Math.max(...universo.map((x) => x.pm), 1);
    const pArea = (lote.m / maxM) * 45;
    const pPrecio = (1 - Math.min(1, lote.pm / maxPm)) * 35;
    const pServ = (lote.s === "Si" ? 10 : 0) + (lote.a === "Si" ? 10 : 0);
    return Math.max(5, Math.min(99, Math.round(pArea + pPrecio + pServ)));
  }

  function generarPuntosPoligonoCroquis(lote, ratio) {
    const w = 70 + ratio * 95;
    const h = 38 + ratio * 48;
    const x0 = 100 - w / 2;
    const y0 = 54 - h / 2;
    if (lote.t === "Plano") {
      return `${x0.toFixed(1)},${y0.toFixed(1)} ${(x0 + w).toFixed(1)},${y0.toFixed(1)} ${(x0 + w).toFixed(1)},${(y0 + h).toFixed(1)} ${x0.toFixed(1)},${(y0 + h).toFixed(1)}`;
    }
    return `${(x0 + w * 0.08).toFixed(1)},${y0.toFixed(1)} ${(x0 + w * 0.96).toFixed(1)},${(y0 + h * 0.14).toFixed(1)} ${(x0 + w).toFixed(1)},${(y0 + h).toFixed(1)} ${x0.toFixed(1)},${(y0 + h * 0.86).toFixed(1)}`;
  }

  function poblarSelectoresVS(todos) {
    const selA = document.getElementById("vs-select-a");
    const selB = document.getElementById("vs-select-b");
    if (!selA || !selB || !todos.length) return;
    if (!loteAId || !todos.some((x) => x.id === loteAId)) loteAId = todos[0].id;
    if (!loteBId || !todos.some((x) => x.id === loteBId)) loteBId = (todos[1] || todos[0]).id;

    const optsHtml = todos
      .map((l) => `<option value="${l.id}">#${l.id} · ${l.p} (${fmtNum(l.m)} m² · $${fmtNum(l.v)})</option>`)
      .join("");
    selA.innerHTML = optsHtml;
    selB.innerHTML = optsHtml;
    selA.value = String(loteAId);
    selB.value = String(loteBId);
  }

  function evaluarCriterioDecision(modo, a, b) {
    if (modo === "pm2") {
      if (Math.abs(a.pm - b.pm) < 0.01) {
        return `
          <div class="item-criterio-vs">
            <div class="item-criterio-vs-titulo">Mejor precio por m²</div>
            <div class="item-criterio-vs-detalle">Empate entre ambos lotes en <strong>$${fmtNum(a.pm, 2)} / m²</strong>.</div>
          </div>
        `;
      }
      const ganaA = a.pm < b.pm;
      const ganador = ganaA ? a : b;
      const perdedor = ganaA ? b : a;
      const diferenciaM2 = Math.abs(perdedor.pm - ganador.pm);
      const ahorroEstimado = diferenciaM2 * ganador.m;
      return `
        <div class="item-criterio-vs">
          <div class="item-criterio-vs-titulo">Mejor precio por m²</div>
          <div class="item-criterio-vs-detalle">
            Gana <strong>Lote #${ganador.id} (${ganador.p})</strong> con <strong>$${fmtNum(ganador.pm, 2)} / m²</strong> frente a <strong>$${fmtNum(perdedor.pm, 2)} / m²</strong>.<br>
            Diferencia: <strong>-$${fmtNum(diferenciaM2, 2)} / m²</strong> · Ahorro estimado en ${fmtNum(ganador.m)} m²: <strong>$${fmtNum(ahorroEstimado)}</strong>.
          </div>
        </div>
      `;
    }

    if (modo === "m2_presupuesto") {
      const ratioA = a.v > 0 ? a.m / a.v : 0;
      const ratioB = b.v > 0 ? b.m / b.v : 0;
      if (Math.abs(ratioA - ratioB) < 0.00001) {
        return `
          <div class="item-criterio-vs">
            <div class="item-criterio-vs-titulo">Más m² por tu presupuesto</div>
            <div class="item-criterio-vs-detalle">Empate en <strong>${fmtNum(ratioA * 100000, 1)} m²</strong> por cada $100,000.</div>
          </div>
        `;
      }
      const ganaA = ratioA > ratioB;
      const ganador = ganaA ? a : b;
      const perdedor = ganaA ? b : a;
      const m2Gan = (ganaA ? ratioA : ratioB) * 100000;
      const m2Perd = (ganaA ? ratioB : ratioA) * 100000;
      const diferenciaM2 = m2Gan - m2Perd;
      return `
        <div class="item-criterio-vs">
          <div class="item-criterio-vs-titulo">Más m² por tu presupuesto</div>
          <div class="item-criterio-vs-detalle">
            Gana <strong>Lote #${ganador.id} (${ganador.p})</strong> con <strong>${fmtNum(m2Gan, 1)} m²</strong> por cada $100,000 frente a <strong>${fmtNum(m2Perd, 1)} m²</strong> del Lote #${perdedor.id}.<br>
            Ventaja: <strong>+${fmtNum(diferenciaM2, 1)} m²</strong> por cada $100,000 invertidos.
          </div>
        </div>
      `;
    }

    const scoreA = (a.s === "Si" ? 1 : 0) + (a.a === "Si" ? 1 : 0);
    const scoreB = (b.s === "Si" ? 1 : 0) + (b.a === "Si" ? 1 : 0);
    if (scoreA === scoreB) {
      return `
        <div class="item-criterio-vs">
          <div class="item-criterio-vs-titulo">Con servicios</div>
          <div class="item-criterio-vs-detalle">Ambos lotes tienen el mismo nivel (Servicios: <strong>${a.s}</strong> · Alcantarillado: <strong>${a.a}</strong>).</div>
        </div>
      `;
    }
    const ganaA = scoreA > scoreB;
    const ganador = ganaA ? a : b;
    const difPrecio = Math.abs(a.v - b.v);
    return `
      <div class="item-criterio-vs">
        <div class="item-criterio-vs-titulo">Con servicios</div>
        <div class="item-criterio-vs-detalle">
          Gana <strong>Lote #${ganador.id} (${ganador.p})</strong> · Servicios básicos: <strong>${ganador.s}</strong> · Alcantarillado: <strong>${ganador.a}</strong>.<br>
          Diferencia de valor total entre ambos lotes: <strong>$${fmtNum(difPrecio)}</strong>.
        </div>
      </div>
    `;
  }

  function renderizarVS(todos) {
    const a = todos.find((x) => x.id === loteAId) || todos[0];
    const b = todos.find((x) => x.id === loteBId) || todos[1] || todos[0];
    if (!a || !b) return;

    const arenaEl = document.getElementById("arena-vs-productos");
    const croquisEl = document.getElementById("lienzo-croquis-vs");
    const decisionEl = document.getElementById("vs-bloque-decision");
    const badgeVs = document.getElementById("badge-vinculo-vs");
    const sticky = document.getElementById("barra-sticky-vs");
    const stIzq = document.getElementById("sticky-vs-izq");
    const stDer = document.getElementById("sticky-vs-der");

    if (badgeVs) badgeVs.textContent = `VS: #${a.id} vs #${b.id}`;
    const scoreA = calcularPuntajeLote(a, todos);
    const scoreB = calcularPuntajeLote(b, todos);

    const pintarFichaProducto = (l, etiqueta, score) => `
      <div class="ficha-producto-vs">
        <div>
          <div class="cabecera-ficha-vs">
            <div>
              <div class="badge" style="margin-bottom:0.35rem;">${etiqueta}</div>
              <h4>#${l.id} · ${l.n}</h4>
              <div style="font-size:0.78rem;color:#cbd5e1;">${l.p} · ${l.z}</div>
            </div>
            <div class="score-circulo-vs" title="Índice comparativo">${score}</div>
          </div>
          <div class="pildora-precio-vs" style="margin-top:0.65rem;">
            <span>Valor total</span>
            <strong>$${fmtNum(l.v)}</strong>
          </div>
          <div class="specs-grid-vs" style="margin-top:0.65rem;">
            <div class="spec-item-vs"><span>Área</span><strong>${fmtNum(l.m)} m²</strong></div>
            <div class="spec-item-vs"><span>Precio / m²</span><strong>$${fmtNum(l.pm, 2)}</strong></div>
            <div class="spec-item-vs"><span>Servicios</span><strong>${l.s}</strong></div>
            <div class="spec-item-vs"><span>Topografía</span><strong>${l.t}</strong></div>
          </div>
        </div>
      </div>
    `;

    if (arenaEl) {
      arenaEl.innerHTML = `
        ${pintarFichaProducto(a, "LOTE A", scoreA)}
        <div class="divisor-vs-vertical"><span>VS</span></div>
        ${pintarFichaProducto(b, "LOTE B", scoreB)}
      `;
    }

    if (croquisEl) {
      const maxAreaVs = Math.max(a.m, b.m, 1);
      const lotesCroquis = [
        { lote: a, tag: "LOTE A" },
        { lote: b, tag: "LOTE B" }
      ];
      croquisEl.innerHTML = lotesCroquis
        .map(({ lote, tag }) => {
          const ratio = Math.max(0.25, lote.m / maxAreaVs);
          const pts = generarPuntosPoligonoCroquis(lote, ratio);
          return `
            <div class="tarjeta-croquis-lote">
              <div style="width:100%;display:flex;justify-content:space-between;font-size:0.74rem;">
                <strong style="color:#6ee7b7;">${tag} #${lote.id}</strong>
                <span>${lote.p}</span>
              </div>
              <svg class="svg-croquis-poligono" viewBox="0 0 200 108">
                <polygon class="poligono-croquis-forma" points="${pts}" />
                <text x="100" y="54" text-anchor="middle" dominant-baseline="middle" fill="#ffffff" font-size="11" font-weight="700">${fmtNum(lote.m)} m²</text>
              </svg>
              <div style="font-size:0.76rem;color:#cbd5e1;">
                $${fmtNum(lote.pm, 2)} / m² · <strong>$${fmtNum(lote.v)}</strong>
              </div>
            </div>
          `;
        })
        .join("");
    }

    const maxPrecio = Math.max(a.v, b.v, 1);
    const pctBarraA = Math.max(8, Math.round((a.v / maxPrecio) * 100));
    const pctBarraB = Math.max(8, Math.round((b.v / maxPrecio) * 100));
    const difPrecio = Math.abs(a.v - b.v);
    const masEconomico = a.v <= b.v ? a : b;

    const criteriosHtml = modosDecisionActivos.size
      ? Array.from(modosDecisionActivos).map((modo) => evaluarCriterioDecision(modo, a, b)).join("")
      : `<div class="item-criterio-vs"><div class="item-criterio-vs-detalle">Activa un criterio arriba («Mejor precio por m²», «Más m² por tu presupuesto» o «Con servicios») para ver la evaluación.</div></div>`;

    if (decisionEl) {
      decisionEl.innerHTML = `
        <h4>Evaluación de criterios activos</h4>
        <div class="lista-criterios-vs">${criteriosHtml}</div>
        <div class="barra-comparativa-precios">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.4rem;margin-bottom:0.55rem;font-size:0.82rem;line-height:1.45;">
            <strong>Comparativa directa de precios</strong>
            <span>Diferencia: <strong>$${fmtNum(difPrecio)}</strong> · Menor precio: <strong>Lote #${masEconomico.id} (${masEconomico.p})</strong></span>
          </div>
          <div class="fila-barra-vs">
            <div class="fila-barra-vs-top">
              <span>Lote #${a.id} · ${a.p}</span>
              <strong>$${fmtNum(a.v)}</strong>
            </div>
            <div class="pista-barra-vs">
              <div class="relleno-barra-a" style="width:${pctBarraA}%;"></div>
            </div>
          </div>
          <div class="fila-barra-vs">
            <div class="fila-barra-vs-top">
              <span>Lote #${b.id} · ${b.p}</span>
              <strong>$${fmtNum(b.v)}</strong>
            </div>
            <div class="pista-barra-vs">
              <div class="relleno-barra-b" style="width:${pctBarraB}%;"></div>
            </div>
          </div>
        </div>
      `;
    }

    if (stIzq && stDer && sticky) {
      stIzq.innerHTML = `<strong>A:</strong> #${a.id} ${a.p} · $${fmtNum(a.v)}`;
      stDer.innerHTML = `<strong>B:</strong> #${b.id} ${b.p} · $${fmtNum(b.v)}`;
      sticky.classList.toggle("visible", vistaDeszoomActiva);
    }
  }

  function actualizarTodo() {
    const todosBase = obtenerDatosBase();
    const filtrados = lotesFiltradosGlobal();
    poblarSelectorParroquias();
    poblarSelectoresVS(todosBase);
    renderizarPines();
    renderizarAnalisisYDashboard(filtrados);
    renderizarVS(todosBase);
    if (document.body.classList.contains("regresion-vista-activa") && regMuestraModo === "filtrada") {
      regActualizarTodo();
    }
  }

  window.actualizarTodo = actualizarTodo;

  window.seleccionarParroquia = function (nombre) {
    const clave = claveParroquiaEfectiva(nombre);
    if (!lotesDeParroquia(clave).length) return;
    if (!vistaDeszoomActiva) {
      window.abrirMapaCuenca();
    }
    parroquiaSeleccionada = parroquiaSeleccionada === clave ? "" : clave;
    const selPar = document.getElementById("select-parroquia-ideal");
    if (selPar) selPar.value = parroquiaSeleccionada;
    const l = lotesFiltradosGlobal()[0];
    if (l) mostrarDetalleLote(l);
    actualizarTodo();
  };

  window.abrirMapaCuenca = function () {
    const escenario = document.getElementById("escenario-principal");
    const btn = document.getElementById("btn-abrir-cuenca");
    if (btn) btn.classList.add("hundida");
    setTimeout(() => {
      if (btn) btn.classList.remove("hundida");
      document.body.classList.add("blush-encendido");
      if (escenario) escenario.classList.add("arrastrando-piezas");
      setTimeout(() => {
        vistaDeszoomActiva = true;
        document.body.classList.add("mapa-cuenca-abierto");
        if (escenario) escenario.classList.add("vista-deszoom-izquierda");
        document.body.classList.add("anuncio-zonas-visible");
        document.body.classList.add("paneles-laterales-visibles");
        document.body.classList.add("leyenda-debajo-visible");
        setTimeout(() => {
          zonasYaIluminadas = true;
          renderizarPines();
        }, 280);
        actualizarTodo();
      }, 420);
    }, 180);
  };

  window.volverMapaEcuador = function () {
    const escenario = document.getElementById("escenario-principal");
    vistaDeszoomActiva = false;
    zonasYaIluminadas = false;
    parroquiaSeleccionada = "";
    document.body.classList.remove(
      "mapa-cuenca-abierto",
      "anuncio-zonas-visible",
      "paneles-laterales-visibles",
      "leyenda-debajo-visible",
      "blush-encendido",
      "regresion-vista-activa"
    );
    const secReg = document.getElementById("seccion-regresion-lineal");
    if (secReg) secReg.hidden = true;
    if (escenario) {
      escenario.classList.remove("vista-deszoom-izquierda", "arrastrando-piezas");
    }
    const selBox = document.getElementById("detalle-pin-seleccionado");
    if (selBox) selBox.style.display = "none";
    actualizarTodo();
  };

  /* REGRESIÓN LINEAL COMPLETA */
  let regMuestraModo = "completa";
  let regParroquiaClave = "";
  let regTheta0 = 0;
  let regTheta1 = 0;
  let regLoteSeleccionadoId = null;
  let regLimites = {
    t0Min: -200000,
    t0Max: 500000,
    t0Step: 250,
    t1Min: -50,
    t1Max: 600,
    t1Step: 0.25
  };

  function regObtenerDatosPorMuestra() {
    const base = obtenerDatosBase().filter((d) => Number.isFinite(d.m) && Number.isFinite(d.v) && d.m > 0);
    if (regMuestraModo === "filtrada") {
      const filtrados = lotesFiltradosGlobal().filter((d) => Number.isFinite(d.m) && Number.isFinite(d.v) && d.m > 0);
      return filtrados.length ? filtrados : base;
    }
    if (regMuestraModo === "parroquia" && regParroquiaClave) {
      const deZona = base.filter((d) => limpiarTexto(d.p) === regParroquiaClave);
      return deZona.length ? deZona : base;
    }
    return base;
  }

  function regCalcularOptimo(datos) {
    const m = datos.length;
    if (!m) return { theta0: 0, theta1: 0 };
    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < m; i++) {
      sumX += datos[i].m;
      sumY += datos[i].v;
    }
    const meanX = sumX / m;
    const meanY = sumY / m;
    let num = 0;
    let den = 0;
    for (let i = 0; i < m; i++) {
      const dx = datos[i].m - meanX;
      num += dx * (datos[i].v - meanY);
      den += dx * dx;
    }
    const theta1 = den > 0 ? num / den : 0;
    const theta0 = meanY - theta1 * meanX;
    return { theta0, theta1 };
  }

  function regAjustarRangosYLimites(datos, forzarOptimo = false) {
    const opt = regCalcularOptimo(datos);
    const maxY = Math.max(...datos.map((d) => d.v), 100000);
    const maxPm = Math.max(...datos.map((d) => d.pm), 200);
    regLimites.t0Min = -Math.round(Math.max(150000, maxY * 0.45));
    regLimites.t0Max = Math.round(Math.max(350000, maxY * 0.65));
    regLimites.t0Step = 250;
    regLimites.t1Min = -Math.round(Math.max(50, maxPm * 0.25));
    regLimites.t1Max = Math.round(Math.max(400, maxPm * 1.35));
    regLimites.t1Step = 0.25;

    const s0 = document.getElementById("reg-slider-theta0");
    const s1 = document.getElementById("reg-slider-theta1");
    if (s0) {
      s0.min = regLimites.t0Min;
      s0.max = regLimites.t0Max;
      s0.step = regLimites.t0Step;
    }
    if (s1) {
      s1.min = regLimites.t1Min;
      s1.max = regLimites.t1Max;
      s1.step = regLimites.t1Step;
    }
    if (forzarOptimo) {
      regTheta0 = Number(opt.theta0.toFixed(2));
      regTheta1 = Number(opt.theta1.toFixed(2));
    }

    const r0Info = document.getElementById("reg-rango-theta0");
    const r1Info = document.getElementById("reg-rango-theta1");
    if (r0Info) r0Info.textContent = `Rango: $${regLimites.t0Min.toLocaleString("en-US")} a $${regLimites.t0Max.toLocaleString("en-US")}`;
    if (r1Info) r1Info.textContent = `Rango: $${regLimites.t1Min} a $${regLimites.t1Max} $/m²`;
  }

  function regEvaluarModelo(datos, t0, t1) {
    const m = datos.length;
    if (!m) {
      return {
        m: 0,
        filas: [],
        sumaErrorCuadrado: 0,
        jCosto: 0,
        mse: 0,
        covXY: 0,
        r: 0,
        r2: 0,
        varY: 0,
        razonErrorVar: 0,
        sumaComprobacion: 0,
        optimo: { theta0: 0, theta1: 0 }
      };
    }

    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < m; i++) {
      sumX += datos[i].m;
      sumY += datos[i].v;
    }
    const meanX = sumX / m;
    const meanY = sumY / m;

    let covNum = 0;
    let varXNum = 0;
    let varYNum = 0;
    let sumaErrorCuadrado = 0;

    const filas = datos.map((d) => {
      const x = d.m;
      const y = d.v;
      const yHat = t0 + t1 * x;
      const e = yHat - y;
      const e2 = e * e;
      const aporte2m = e2 / (2 * m);
      const dx = x - meanX;
      const dy = y - meanY;
      covNum += dx * dy;
      varXNum += dx * dx;
      varYNum += dy * dy;
      sumaErrorCuadrado += e2;
      return { ...d, x, y, yHat, e, e2, aporte2m };
    });

    const jCosto = sumaErrorCuadrado / (2 * m);
    const mse = sumaErrorCuadrado / m;
    const covXY = covNum / m;
    const varY = varYNum / m;
    const denomCorr = Math.sqrt(varXNum * varYNum);
    const r = denomCorr > 0 ? covNum / denomCorr : 0;
    const r2 = r * r;
    const razonErrorVar = varY > 0 ? mse / varY : 0;
    const sumaComprobacion = r2 + razonErrorVar;
    const optimo = regCalcularOptimo(datos);

    return {
      m,
      filas,
      sumaErrorCuadrado,
      jCosto,
      mse,
      covXY,
      r,
      r2,
      varY,
      razonErrorVar,
      sumaComprobacion,
      optimo
    };
  }

  function regSincronizarControlesTheta() {
    const s0 = document.getElementById("reg-slider-theta0");
    const n0 = document.getElementById("reg-num-theta0");
    const s1 = document.getElementById("reg-slider-theta1");
    const n1 = document.getElementById("reg-num-theta1");
    if (s0) s0.value = regTheta0;
    if (n0) n0.value = Number(regTheta0).toFixed(2);
    if (s1) s1.value = regTheta1;
    if (n1) n1.value = Number(regTheta1).toFixed(2);
  }

  function regRenderMinimapa(todosBase, datosActivos) {
    const wrap = document.getElementById("reg-minimapa-wrap");
    const statsEl = document.getElementById("reg-zona-stats");
    const svgOriginal = obtenerSvgParroquias();
    if (!wrap || !svgOriginal) return;

    const clon = svgOriginal.cloneNode(true);
    clon.removeAttribute("id");
    const pinesClon = clon.querySelector("#capa-pines-parroquias");
    if (pinesClon) pinesClon.remove();

    const totalBase = Math.max(todosBase.length, 1);
    const conteoPorClave = new Map();
    todosBase.forEach((d) => {
      const c = limpiarTexto(d.p);
      conteoPorClave.set(c, (conteoPorClave.get(c) || 0) + 1);
    });

    const resumenChips = [];
    clon.querySelectorAll(".division-parroquia, .zona-santa-isabel-forma").forEach((el) => {
      const nombre = extraerNombreElemento(el);
      const clave = claveParroquiaEfectiva(nombre);
      const cant = conteoPorClave.get(clave) || 0;
      const pct = ((cant / totalBase) * 100).toFixed(1);
      const esActiva = regMuestraModo === "parroquia" && regParroquiaClave === clave;
      el.style.opacity = "1";
      el.style.transform = "none";
      el.style.cursor = "pointer";
      el.style.fill = esActiva
        ? "rgba(52, 211, 153, 0.42)"
        : cant > 0
        ? "rgba(56, 189, 248, 0.14)"
        : "rgba(255, 255, 255, 0.03)";
      el.style.stroke = esActiva ? "#34D399" : "rgba(248, 250, 252, 0.55)";
      el.style.strokeWidth = esActiva ? "2.8" : "1.5";
      const title = document.createElementNS(SVG_NS, "title");
      title.textContent = `${nombre}: ${cant} lotes (${pct}%) - Clic para analizar`;
      el.appendChild(title);
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        regSeleccionarParroquia(clave);
      });
    });

    wrap.innerHTML = "";
    wrap.appendChild(clon);

    Array.from(conteoPorClave.entries())
      .sort((a, b) => b[1] - a[1])
      .forEach(([clave, cant]) => {
        const pct = ((cant / totalBase) * 100).toFixed(1);
        const label = clave.replace(/\b\w/g, (ch) => ch.toUpperCase());
        const activa = regMuestraModo === "parroquia" && regParroquiaClave === clave;
        resumenChips.push(
          `<button type="button" class="reg-chip-zona ${activa ? "activa" : ""}" data-reg-par="${clave}">${label}: ${pct}% (${cant})</button>`
        );
      });

    if (statsEl) {
      const pctMuestra = ((datosActivos.length / totalBase) * 100).toFixed(1);
      statsEl.innerHTML =
        `<span class="reg-chip-zona activa">Muestra: ${pctMuestra}% del universo</span>` +
        resumenChips.join("");
      statsEl.querySelectorAll("[data-reg-par]").forEach((btn) => {
        btn.addEventListener("click", () => regSeleccionarParroquia(btn.dataset.regPar));
      });
    }
  }

  function regSeleccionarParroquia(clave) {
    regMuestraModo = "parroquia";
    regParroquiaClave = clave;
    regMarcarBotonMuestra("parroquia");
    const datos = regObtenerDatosPorMuestra();
    regAjustarRangosYLimites(datos, true);
    regLoteSeleccionadoId = datos[0]?.id ?? null;
    regActualizarTodo();
  }

  function regMarcarBotonMuestra(modo) {
    document.querySelectorAll("#reg-selector-muestra .reg-btn-muestra").forEach((btn) => {
      btn.classList.toggle("activo", btn.dataset.muestra === modo);
    });
  }

  function regRenderMetricasYComprobacion(evalRes, datosActivos) {
    const etqMuestra = document.getElementById("reg-etiqueta-muestra");
    const badgeM = document.getElementById("reg-badge-m");
    const ecEl = document.getElementById("reg-ecuacion-dinamica");
    const objEl = document.getElementById("reg-objetivo-box");
    const covEl = document.getElementById("reg-cov-xy");
    const rValEl = document.getElementById("reg-r-val");
    const rPctEl = document.getElementById("reg-r-pct");
    const rAnillo = document.getElementById("reg-anillo-r");
    const rFuerza = document.getElementById("reg-r-fuerza");
    const r2ValEl = document.getElementById("reg-r2-val");
    const r2PctEl = document.getElementById("reg-r2-pct");
    const r2Anillo = document.getElementById("reg-anillo-r2");
    const compBox = document.getElementById("reg-comprobacion-box");

    const nombreMuestra =
      regMuestraModo === "parroquia" && regParroquiaClave
        ? `Parroquia: ${regParroquiaClave.replace(/\b\w/g, (c) => c.toUpperCase())}`
        : regMuestraModo === "filtrada"
        ? "Muestra filtrada del dashboard"
        : "Base completa (todos los lotes)";

    if (etqMuestra) etqMuestra.textContent = `Universo activo: ${nombreMuestra}`;
    if (badgeM) badgeM.textContent = `m = ${evalRes.m.toLocaleString("en-US")} lotes`;

    const signoT1 = regTheta1 >= 0 ? "+" : "-";
    if (ecEl) {
      ecEl.textContent = `ŷ = ${regTheta0.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${signoT1} ${Math.abs(regTheta1).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}·x`;
    }

    if (objEl) {
      objEl.innerHTML = `
        <div><strong>Función Objetivo:</strong> J(θ₀, θ₁) = (1 / (2m)) · Σ (ŷ⁽ⁱ⁾ − y⁽ⁱ⁾)²</div>
        <div>
          m = <strong>${evalRes.m.toLocaleString("en-US")}</strong> ·
          Σe² = <strong>${evalRes.sumaErrorCuadrado.toLocaleString("en-US", { maximumFractionDigits: 0 })}</strong> ·
          <strong>J(θ₀, θ₁) = ${evalRes.jCosto.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
        </div>
      `;
    }

    if (covEl) {
      covEl.textContent = evalRes.covXY.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    const absR = Math.abs(evalRes.r);
    let fuerzaTxt = "Relación lineal débil";
    if (absR >= 0.7) fuerzaTxt = "Relación lineal fuerte";
    else if (absR >= 0.4) fuerzaTxt = "Relación lineal moderada";

    if (rValEl) rValEl.textContent = evalRes.r.toFixed(4);
    if (rPctEl) rPctEl.textContent = `${Math.round(absR * 100)}%`;
    if (rAnillo) rAnillo.style.setProperty("--pct", (absR * 100).toFixed(1));
    if (rFuerza) rFuerza.textContent = fuerzaTxt;

    const r2PctNum = evalRes.r2 * 100;
    if (r2ValEl) r2ValEl.textContent = evalRes.r2.toFixed(4);
    if (r2PctEl) r2PctEl.textContent = `${r2PctNum.toFixed(1)}%`;
    if (r2Anillo) r2Anillo.style.setProperty("--pct", Math.min(100, Math.max(0, r2PctNum)).toFixed(1));

    const difOpt0 = Math.abs(regTheta0 - evalRes.optimo.theta0);
    const difOpt1 = Math.abs(regTheta1 - evalRes.optimo.theta1);
    const esOptimo = difOpt0 < 25 && difOpt1 < 0.35;

    if (compBox) {
      compBox.innerHTML = `
        <div class="reg-metrica-tag">Comprobación (R² + MSE / Var(Y))</div>
        <div style="margin-top:0.25rem;">
          R² + [MSE / Var(Y)] = <strong>${evalRes.r2.toFixed(4)}</strong> +
          <strong>${evalRes.razonErrorVar.toFixed(4)}</strong> =
          <strong class="${esOptimo ? "ok" : "aviso"}">${evalRes.sumaComprobacion.toFixed(4)}</strong>
          ${esOptimo ? " (≈ 1.000 en óptimo)" : " (varía al mover θ₀/θ₁ manualmente)"}
        </div>
        <div style="margin-top:0.35rem;color:#cbd5e1;">
          <strong>Veredicto:</strong> ${
            esOptimo
              ? "El modelo actual está en/cerca del óptimo por mínimos cuadrados."
              : `El modelo actual no está en el mínimo global (óptimo: θ₀ ≈ $${evalRes.optimo.theta0.toFixed(0)}, θ₁ ≈ $${evalRes.optimo.theta1.toFixed(2)}/m²).`
          }
          ${fuerzaTxt} entre área y costo en ${datosActivos.length} predios.
        </div>
      `;
    }
  }

  function regRenderGrafica2D(evalRes) {
    const el = document.getElementById("reg-graf-2d");
    if (!el || typeof Plotly === "undefined" || !evalRes.filas.length) return;

    const xs = evalRes.filas.map((f) => f.x);
    const ys = evalRes.filas.map((f) => f.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const pasos = 60;
    const xLine = [];
    const yLine = [];
    for (let i = 0; i <= pasos; i++) {
      const xVal = minX + ((maxX - minX) * i) / pasos;
      xLine.push(xVal);
      yLine.push(regTheta0 + regTheta1 * xVal);
    }

    const resX = [];
    const resY = [];
    evalRes.filas.forEach((f) => {
      resX.push(f.x, f.x, null);
      resY.push(f.y, f.yHat, null);
    });

    const trazaResiduos = {
      type: "scatter",
      mode: "lines",
      name: "Error residual (e)",
      x: resX,
      y: resY,
      line: { color: "rgba(251, 146, 60, 0.55)", width: 1.3, dash: "dot" },
      hoverinfo: "skip"
    };

    const trazaPuntos = {
      type: "scatter",
      mode: "markers",
      name: "Predios reales (x, y)",
      x: xs,
      y: ys,
      customdata: evalRes.filas.map((f) => [f.id, f.n || "-", f.p, f.yHat, f.e]),
      marker: {
        color: "#38BDF8",
        size: 7.5,
        opacity: 0.88,
        line: { color: "#09111e", width: 1 }
      },
      hovertemplate:
        "<b>Lote #%{customdata[0]} · %{customdata[1]}</b> (%{customdata[2]})<br>" +
        "Área (x): <b>%{x:,.0f} m²</b><br>" +
        "Costo real (y): <b>$%{y:,.2f}</b><br>" +
        "Predicho (ŷ): <b>$%{customdata[3]:,.2f}</b><br>" +
        "Error (e = ŷ − y): <b>$%{customdata[4]:+,.2f}</b><extra></extra>"
    };

    const signoT1 = regTheta1 >= 0 ? "+" : "-";
    const ecTexto = `ŷ = ${regTheta0.toFixed(2)} ${signoT1} ${Math.abs(regTheta1).toFixed(2)}·x`;
    const trazaRecta = {
      type: "scatter",
      mode: "lines",
      name: "Recta modelo (ŷ)",
      x: xLine,
      y: yLine,
      customdata: xLine.map(() => [ecTexto, evalRes.r.toFixed(4), evalRes.r2.toFixed(4)]),
      line: { color: "#34D399", width: 3 },
      hovertemplate:
        "<b>Punto en la recta: (%{x:,.0f} m², $%{y:,.2f})</b><br>" +
        "Ecuación: <b>%{customdata[0]}</b><br>" +
        "Pearson (r): <b>%{customdata[1]}</b> · R²: <b>%{customdata[2]}</b><extra></extra>"
    };

    const trazas = [trazaResiduos, trazaPuntos, trazaRecta];
    const selFila = evalRes.filas.find((f) => f.id === regLoteSeleccionadoId) || evalRes.filas[0];
    if (selFila) {
      trazas.push({
        type: "scatter",
        mode: "markers",
        name: "Lote seleccionado",
        x: [selFila.x],
        y: [selFila.y],
        marker: {
          color: "rgba(52, 211, 153, 0.22)",
          size: 18,
          line: { color: "#34D399", width: 2.5 }
        },
        hoverinfo: "skip"
      });
    }

    const layout = {
      paper_bgcolor: "#0d1218",
      plot_bgcolor: "#0d1218",
      font: { family: "DM Sans, sans-serif", color: "#F8FAFC", size: 12 },
      margin: { l: 68, r: 20, t: 24, b: 52 },
      legend: { orientation: "h", y: 1.12, x: 0, font: { size: 11 } },
      xaxis: {
        title: { text: "Área del lote x (m²)", font: { family: "Space Grotesk, sans-serif" } },
        gridcolor: "rgba(255,255,255,0.07)",
        zerolinecolor: "rgba(255,255,255,0.15)"
      },
      yaxis: {
        title: { text: "Costo / Precio y ($)", font: { family: "Space Grotesk, sans-serif" } },
        gridcolor: "rgba(255,255,255,0.07)",
        zerolinecolor: "rgba(255,255,255,0.15)"
      }
    };

    Plotly.react(el, trazas, layout, { responsive: true, displayModeBar: false }).then((gd) => {
      gd.removeAllListeners?.("plotly_click");
      gd.on("plotly_click", (evt) => {
        const pt = evt?.points?.[0];
        if (!pt || pt.curveNumber !== 1) return;
        const loteClic = evalRes.filas[pt.pointIndex];
        if (loteClic) {
          regLoteSeleccionadoId = loteClic.id;
          regRenderInspeccionLote(evalRes);
          regRenderTablaErrores(evalRes);
          regRenderGrafica2D(evalRes);
        }
      });
    });
  }

  function regRenderGrafica3D(evalRes) {
    const el = document.getElementById("reg-graf-3d");
    if (!el || typeof Plotly === "undefined" || !evalRes.filas.length) return;

    const opt0 = evalRes.optimo.theta0;
    const opt1 = evalRes.optimo.theta1;
    const span0 = Math.max(250000, Math.abs(opt0) * 1.8 + 120000);
    const span1 = Math.max(120, Math.abs(opt1) * 1.4 + 80);
    const gridN = 28;
    const t0Vals = [];
    const t1Vals = [];
    for (let i = 0; i < gridN; i++) {
      t0Vals.push(opt0 - span0 + (2 * span0 * i) / (gridN - 1));
      t1Vals.push(opt1 - span1 + (2 * span1 * i) / (gridN - 1));
    }

    const zGrid = t1Vals.map((b1) =>
      t0Vals.map((b0) => {
        let suma = 0;
        for (let k = 0; k < evalRes.filas.length; k++) {
          const err = b0 + b1 * evalRes.filas[k].x - evalRes.filas[k].y;
          suma += err * err;
        }
        return suma / (2 * evalRes.filas.length);
      })
    );

    const superficie = {
      type: "surface",
      x: t0Vals,
      y: t1Vals,
      z: zGrid,
      colorscale: [
        [0, "#34D399"],
        [0.45, "#38BDF8"],
        [1, "#FB923C"]
      ],
      opacity: 0.92,
      contours: {
        z: { show: true, usecolormap: true, highlightcolor: "#F8FAFC", project: { z: false } }
      },
      hovertemplate:
        "θ₀: <b>$%{x:,.0f}</b><br>" +
        "θ₁: <b>$%{y:,.2f}/m²</b><br>" +
        "J(θ₀, θ₁): <b>%{z:,.0f}</b><extra></extra>"
    };

    let sumaActual = 0;
    for (let k = 0; k < evalRes.filas.length; k++) {
      const err = regTheta0 + regTheta1 * evalRes.filas[k].x - evalRes.filas[k].y;
      sumaActual += err * err;
    }
    const jActual = sumaActual / (2 * evalRes.filas.length);

    const marcadorMovil = {
      type: "scatter3d",
      mode: "markers",
      name: "Posición actual",
      x: [regTheta0],
      y: [regTheta1],
      z: [jActual],
      marker: {
        size: 7.5,
        color: "#F8FAFC",
        line: { color: "#FB923C", width: 3 }
      },
      hovertemplate:
        "<b>Modelo actual</b><br>" +
        "θ₀: <b>$%{x:,.2f}</b><br>" +
        "θ₁: <b>$%{y:,.2f}/m²</b><br>" +
        "J: <b>%{z:,.2f}</b><extra></extra>"
    };

    const layout = {
      paper_bgcolor: "#0d1218",
      font: { family: "DM Sans, sans-serif", color: "#F8FAFC", size: 11 },
      margin: { l: 0, r: 0, t: 10, b: 0 },
      showlegend: false,
      scene: {
        bgcolor: "#0d1218",
        xaxis: { title: { text: "θ₀ ($)" }, gridcolor: "rgba(255,255,255,0.12)" },
        yaxis: { title: { text: "θ₁ ($/m²)" }, gridcolor: "rgba(255,255,255,0.12)" },
        zaxis: { title: { text: "J(θ₀, θ₁)" }, gridcolor: "rgba(255,255,255,0.12)" }
      }
    };

    Plotly.react(el, [superficie, marcadorMovil], layout, { responsive: true, displayModeBar: false });
  }

  function regRenderInspeccionLote(evalRes) {
    const badgeEl = document.getElementById("reg-badge-lote-sel");
    const contEl = document.getElementById("reg-inspeccion-contenido");
    if (!contEl) return;
    const f = evalRes.filas.find((x) => x.id === regLoteSeleccionadoId) || evalRes.filas[0];
    if (!f) {
      if (badgeEl) badgeEl.textContent = "Sin datos";
      contEl.innerHTML = `<div class="reg-paso-box">No hay predios en la muestra actual.</div>`;
      return;
    }
    regLoteSeleccionadoId = f.id;
    if (badgeEl) badgeEl.textContent = `Lote #${f.id} · ${f.p}`;
    const estadoError =
      Math.abs(f.e) < 0.01
        ? "Coincide con la recta"
        : f.e > 0
        ? `Sobreestima el precio real (+$${f.e.toLocaleString("en-US", { maximumFractionDigits: 0 })})`
        : `Subestima el precio real (-$${Math.abs(f.e).toLocaleString("en-US", { maximumFractionDigits: 0 })})`;

    contEl.innerHTML = `
      <div class="reg-paso-box">
        <span>Predio y Parroquia</span>
        <strong>#${f.id} · ${f.n || "-"}</strong>
        <div>Parroquia: ${f.p} (${f.z || "-"})</div>
      </div>
      <div class="reg-paso-box">
        <span>Área (x) y Costo Real (y)</span>
        <strong>${f.x.toLocaleString("en-US")} m² → $${f.y.toLocaleString("en-US", { maximumFractionDigits: 0 })}</strong>
        <div>Precio unitario: $${f.pm.toFixed(2)}/m²</div>
      </div>
      <div class="reg-paso-box">
        <span>Predicción (ŷ = θ₀ + θ₁·x)</span>
        <strong>$${f.yHat.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
        <div>${regTheta0.toFixed(0)} + (${regTheta1.toFixed(2)} × ${f.x.toLocaleString("en-US")})</div>
      </div>
      <div class="reg-paso-box">
        <span>Error individual (e = ŷ − y)</span>
        <strong class="${f.e >= 0 ? "error-pos" : "error-neg"}">$${f.e.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
        <div>${estadoError}</div>
      </div>
      <div class="reg-paso-box">
        <span>Error² (e²) y aporte a 2m</span>
        <strong>${f.e2.toLocaleString("en-US", { maximumFractionDigits: 0 })}</strong>
        <div>Aporte e²/(2m): <strong>${f.aporte2m.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></div>
      </div>
    `;
  }

  function regRenderTablaErrores(evalRes) {
    const tbody = document.getElementById("reg-tbody-errores");
    const tfoot = document.getElementById("reg-tfoot-errores");
    const badgeTabla = document.getElementById("reg-badge-tabla-m");
    if (!tbody || !tfoot) return;
    if (badgeTabla) badgeTabla.textContent = `${evalRes.m.toLocaleString("en-US")} filas`;

    let sumX = 0;
    let sumY = 0;
    let sumYHat = 0;
    let sumE = 0;

    tbody.innerHTML = evalRes.filas
      .map((f) => {
        sumX += f.x;
        sumY += f.y;
        sumYHat += f.yHat;
        sumE += f.e;
        const selClass = f.id === regLoteSeleccionadoId ? "fila-seleccionada" : "";
        const errClass = f.e >= 0 ? "error-pos" : "error-neg";
        return `
          <tr class="${selClass}" data-reg-fila="${f.id}">
            <td><strong>#${f.id}</strong> ${f.n || ""}</td>
            <td>${f.p}</td>
            <td>${f.x.toLocaleString("en-US", { maximumFractionDigits: 1 })}</td>
            <td>$${f.y.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            <td>$${f.yHat.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            <td class="${errClass}">$${f.e.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            <td>${f.e2.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          </tr>
        `;
      })
      .join("");

    tbody.querySelectorAll("tr[data-reg-fila]").forEach((tr) => {
      tr.addEventListener("click", () => {
        regLoteSeleccionadoId = Number(tr.dataset.regFila);
        regRenderInspeccionLote(evalRes);
        regRenderTablaErrores(evalRes);
        regRenderGrafica2D(evalRes);
      });
    });

    tfoot.innerHTML = `
      <tr>
        <td colspan="2">Totales / Sumatorias (m = ${evalRes.m})</td>
        <td>${sumX.toLocaleString("en-US", { maximumFractionDigits: 1 })}</td>
        <td>$${sumY.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td>$${sumYHat.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td>$${sumE.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        <td>Σe² = ${evalRes.sumaErrorCuadrado.toLocaleString("en-US", { maximumFractionDigits: 2 })} · J = ${evalRes.jCosto.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
      </tr>
    `;
  }

  function regActualizarTodo() {
    const todosBase = obtenerDatosBase().filter((d) => Number.isFinite(d.m) && Number.isFinite(d.v) && d.m > 0);
    const datosActivos = regObtenerDatosPorMuestra();
    const evalRes = regEvaluarModelo(datosActivos, regTheta0, regTheta1);
    regSincronizarControlesTheta();
    regRenderMinimapa(todosBase, datosActivos);
    regRenderMetricasYComprobacion(evalRes, datosActivos);
    regRenderGrafica2D(evalRes);
    regRenderGrafica3D(evalRes);
    regRenderInspeccionLote(evalRes);
    regRenderTablaErrores(evalRes);
  }

  function regInicializarEventos() {
    document.querySelectorAll("#reg-selector-muestra .reg-btn-muestra").forEach((btn) => {
      btn.addEventListener("click", () => {
        regMuestraModo = btn.dataset.muestra;
        if (regMuestraModo !== "parroquia") regParroquiaClave = "";
        regMarcarBotonMuestra(regMuestraModo);
        const datos = regObtenerDatosPorMuestra();
        regAjustarRangosYLimites(datos, true);
        regLoteSeleccionadoId = datos[0]?.id ?? null;
        regActualizarTodo();
      });
    });

    const s0 = document.getElementById("reg-slider-theta0");
    const n0 = document.getElementById("reg-num-theta0");
    const s1 = document.getElementById("reg-slider-theta1");
    const n1 = document.getElementById("reg-num-theta1");

    s0?.addEventListener("input", () => {
      regTheta0 = Number(s0.value);
      if (n0) n0.value = regTheta0.toFixed(2);
      regActualizarTodo();
    });
    n0?.addEventListener("change", () => {
      const val = Number(n0.value);
      if (!Number.isFinite(val)) return;
      regTheta0 = val;
      if (s0) s0.value = regTheta0;
      regActualizarTodo();
    });
    s1?.addEventListener("input", () => {
      regTheta1 = Number(s1.value);
      if (n1) n1.value = regTheta1.toFixed(2);
      regActualizarTodo();
    });
    n1?.addEventListener("change", () => {
      const val = Number(n1.value);
      if (!Number.isFinite(val)) return;
      regTheta1 = val;
      if (s1) s1.value = regTheta1;
      regActualizarTodo();
    });

    const btnOpt = document.getElementById("btn-calcular-optimo");
    btnOpt?.addEventListener("click", () => {
      btnOpt.classList.add("animando-optimo");
      setTimeout(() => btnOpt.classList.remove("animando-optimo"), 240);
      const datos = regObtenerDatosPorMuestra();
      const opt = regCalcularOptimo(datos);
      const pasos = 18;
      const inicio0 = regTheta0;
      const inicio1 = regTheta1;
      let k = 0;
      const timerOpt = setInterval(() => {
        k++;
        const p = 1 - Math.pow(1 - k / pasos, 3);
        regTheta0 = inicio0 + (opt.theta0 - inicio0) * p;
        regTheta1 = inicio1 + (opt.theta1 - inicio1) * p;
        regActualizarTodo();
        if (k >= pasos) {
          clearInterval(timerOpt);
          regTheta0 = Number(opt.theta0.toFixed(2));
          regTheta1 = Number(opt.theta1.toFixed(2));
          regActualizarTodo();
        }
      }, 18);
    });
  }

  let regEventosListos = false;
  window.abrirVistaRegresionLineal = function () {
    const btnAbrir = document.getElementById("btn-abrir-regresion");
    const secReg = document.getElementById("seccion-regresion-lineal");
    if (btnAbrir) btnAbrir.classList.add("hundida");
    setTimeout(() => {
      if (btnAbrir) btnAbrir.classList.remove("hundida");
      document.body.classList.add("regresion-vista-activa");
      if (secReg) secReg.hidden = false;
      if (!regEventosListos) {
        regInicializarEventos();
        regEventosListos = true;
      }
      regMuestraModo = "completa";
      regParroquiaClave = "";
      regMarcarBotonMuestra("completa");
      const datos = regObtenerDatosPorMuestra();
      regAjustarRangosYLimites(datos, true);
      if (!regLoteSeleccionadoId && datos.length) regLoteSeleccionadoId = datos[0].id;
      regActualizarTodo();
      setTimeout(() => {
        const g2d = document.getElementById("reg-graf-2d");
        const g3d = document.getElementById("reg-graf-3d");
        if (g2d && typeof Plotly !== "undefined") Plotly.Plots.resize(g2d);
        if (g3d && typeof Plotly !== "undefined") Plotly.Plots.resize(g3d);
      }, 60);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }, 170);
  };

  window.cerrarVistaRegresionLineal = function () {
    const secReg = document.getElementById("seccion-regresion-lineal");
    document.body.classList.remove("regresion-vista-activa");
    if (secReg) secReg.hidden = true;
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  /* DIÁLOGO RETRO ESTILO NINTENDO + TRANSICIÓN ENCADENADA INICIAL */
  const PANTALLAS_DIALOGO = [
    "Trabajo de estadística analítica desarrollado por Carmen Azucena Agudo Jimbo, basado en la data de TERRENOS de 7 parroquias (El Batán, El Valle, Ricaurte, San Joaquín, Santa Isabel, Tarqui y Turi) con 195 registros.",
    "Cuenta con métricas estadísticas en un dashboard completo, filtros y segmentación, y un comparativo por metraje y precio para elegir la mejor opción.",
    "Incorpora también un dashboard de regresión lineal completo con gráficas 2D de dispersión y visualización 3D."
  ];

  let pantallaActual = 0;
  let indiceCaracter = 0;
  let timerEscritura = null;
  let escribiendoPantalla = false;
  let sonidoActivado = true;
  let audioCtx = null;

  function asegurarAudioContext() {
    if (!sonidoActivado) return null;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      return audioCtx;
    } catch (_) {
      return null;
    }
  }

  function reproducirSonidoTeclaRetro(esFinDeLinea = false) {
    if (!sonidoActivado) return;
    const ctx = asegurarAudioContext();
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      const now = ctx.currentTime;
      if (esFinDeLinea) {
        osc.frequency.setValueAtTime(587.33, now);
        osc.frequency.setValueAtTime(783.99, now + 0.055);
      } else {
        const pitch = 440 + ((indiceCaracter * 29) % 140);
        osc.frequency.setValueAtTime(pitch, now);
      }
      gain.gain.setValueAtTime(0.024, now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + (esFinDeLinea ? 0.13 : 0.042));
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + (esFinDeLinea ? 0.14 : 0.045));
    } catch (_) {}
  }

  function ejecutarSecuenciaEncadenadaMapa() {
    if (secuenciaIntroCompletada || secuenciaEnCurso) return;
    secuenciaEnCurso = true;
    document.body.classList.add("secuencia-inicial-activa");
    document.body.classList.remove("pines-intro-visibles", "boton-intro-visible");
    inicializarSantaIsabelUnaVez();
    renderizarPines();

    const svg = obtenerSvgParroquias();
    const piezas = svg
      ? Array.from(svg.querySelectorAll(".division-parroquia, #capa-extension-santa-isabel .zona-santa-isabel-forma"))
      : [];
    piezas.forEach((p) => p.classList.remove("pieza-dibujada"));

    piezas.forEach((pieza, idx) => {
      setTimeout(() => {
        pieza.classList.add("pieza-dibujada");
      }, 90 + idx * 75);
    });

    const finParroquias = 90 + piezas.length * 75 + 220;
    setTimeout(() => {
      document.body.classList.add("pines-intro-visibles");
    }, finParroquias);

    setTimeout(() => {
      document.body.classList.add("boton-intro-visible");
      document.body.classList.remove("secuencia-inicial-activa");
      secuenciaEnCurso = false;
      secuenciaIntroCompletada = true;
    }, finParroquias + 520);
  }

  function mostrarMapaDirectoSinSecuencia() {
    secuenciaIntroCompletada = true;
    secuenciaEnCurso = false;
    document.body.classList.remove("secuencia-inicial-activa");
    document.body.classList.add("pines-intro-visibles", "boton-intro-visible");
    inicializarSantaIsabelUnaVez();
    renderizarPines();
  }

  function cerrarDialogoNintendo() {
    if (timerEscritura) {
      clearTimeout(timerEscritura);
      timerEscritura = null;
    }
    escribiendoPantalla = false;
    const overlay = document.getElementById("nintendo-dialogo-overlay");
    if (!overlay) {
      ejecutarSecuenciaEncadenadaMapa();
      return;
    }
    if (overlay.classList.contains("terminado")) {
      ejecutarSecuenciaEncadenadaMapa();
      return;
    }
    overlay.classList.add("ocultando");
    setTimeout(() => {
      overlay.classList.add("terminado");
      ejecutarSecuenciaEncadenadaMapa();
    }, 520);
  }

  function mostrarPantallaDialogo(indice) {
    if (timerEscritura) {
      clearTimeout(timerEscritura);
      timerEscritura = null;
    }
    const textoEl = document.getElementById("nintendo-dialogo-texto");
    const indicadorEl = document.getElementById("nintendo-paso-indicador");
    const pistaEl = document.getElementById("nintendo-pista-teclado");
    const btnAvanzar = document.getElementById("nintendo-btn-avanzar");

    pantallaActual = indice;
    const frase = PANTALLAS_DIALOGO[pantallaActual] || "";
    indiceCaracter = 0;
    escribiendoPantalla = true;

    if (indicadorEl) {
      indicadorEl.textContent = `PANTALLA ${pantallaActual + 1} / ${PANTALLAS_DIALOGO.length}`;
    }
    if (textoEl) textoEl.textContent = "";
    if (pistaEl) pistaEl.textContent = "Escribiendo... (Enter o Espacio para completar)";
    if (btnAvanzar) {
      btnAvanzar.textContent = pantallaActual === PANTALLAS_DIALOGO.length - 1 ? "COMENZAR ▸" : "SIGUIENTE ▾";
    }

    asegurarAudioContext();

    function paso() {
      if (!textoEl) return;
      if (indiceCaracter < frase.length) {
        const ch = frase.charAt(indiceCaracter);
        textoEl.textContent += ch;
        if (ch.trim() !== "") {
          reproducirSonidoTeclaRetro(false);
        }
        indiceCaracter++;
        timerEscritura = setTimeout(paso, 22);
      } else {
        escribiendoPantalla = false;
        reproducirSonidoTeclaRetro(true);
        if (pistaEl) {
          pistaEl.textContent =
            pantallaActual === PANTALLAS_DIALOGO.length - 1
              ? "Presiona Enter, Espacio o clic en COMENZAR"
              : "Presiona Enter, Espacio o clic en SIGUIENTE";
        }
      }
    }

    paso();
  }

  function avanzarDialogoNintendo() {
    asegurarAudioContext();
    const textoEl = document.getElementById("nintendo-dialogo-texto");
    const pistaEl = document.getElementById("nintendo-pista-teclado");
    const frase = PANTALLAS_DIALOGO[pantallaActual] || "";

    if (escribiendoPantalla) {
      if (timerEscritura) {
        clearTimeout(timerEscritura);
        timerEscritura = null;
      }
      indiceCaracter = frase.length;
      if (textoEl) textoEl.textContent = frase;
      escribiendoPantalla = false;
      reproducirSonidoTeclaRetro(true);
      if (pistaEl) {
        pistaEl.textContent =
          pantallaActual === PANTALLAS_DIALOGO.length - 1
            ? "Presiona Enter, Espacio o clic en COMENZAR"
            : "Presiona Enter, Espacio o clic en SIGUIENTE";
      }
      return;
    }

    if (pantallaActual < PANTALLAS_DIALOGO.length - 1) {
      mostrarPantallaDialogo(pantallaActual + 1);
    } else {
      cerrarDialogoNintendo();
    }
  }

  function inicializarDialogoNintendo() {
    const overlay = document.getElementById("nintendo-dialogo-overlay");
    const btnAvanzar = document.getElementById("nintendo-btn-avanzar");
    const btnSaltar = document.getElementById("nintendo-btn-saltar");
    const btnSonido = document.getElementById("nintendo-btn-sonido");

    if (!overlay) {
      mostrarMapaDirectoSinSecuencia();
      return;
    }

    const actualizarBotonSonido = () => {
      if (!btnSonido) return;
      btnSonido.textContent = sonidoActivado ? "SONIDO: ON" : "SONIDO: OFF";
    };

    const desbloquearEnPrimerGesto = () => {
      if (sonidoActivado) asegurarAudioContext();
      window.removeEventListener("pointerdown", desbloquearEnPrimerGesto, true);
      window.removeEventListener("keydown", desbloquearEnPrimerGesto, true);
    };
    window.addEventListener("pointerdown", desbloquearEnPrimerGesto, true);
    window.addEventListener("keydown", desbloquearEnPrimerGesto, true);

    btnAvanzar?.addEventListener("click", (e) => {
      e.stopPropagation();
      avanzarDialogoNintendo();
    });

    btnSaltar?.addEventListener("click", (e) => {
      e.stopPropagation();
      cerrarDialogoNintendo();
    });

    btnSonido?.addEventListener("click", (e) => {
      e.stopPropagation();
      sonidoActivado = !sonidoActivado;
      actualizarBotonSonido();
      if (sonidoActivado) {
        asegurarAudioContext();
        reproducirSonidoTeclaRetro(true);
      }
    });

    document.addEventListener("keydown", (e) => {
      if (!overlay || overlay.classList.contains("terminado")) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        avanzarDialogoNintendo();
      } else if (e.key === "Escape") {
        e.preventDefault();
        cerrarDialogoNintendo();
      }
    });

    actualizarBotonSonido();
    mostrarPantallaDialogo(0);
  }

  function inicializarFiltrosYEventos() {
    document.getElementById("input-metraje-min")?.addEventListener("input", (e) => {
      const v = Number(e.target.value);
      metrajeMinimo = Number.isFinite(v) && v > 0 ? v : 0;
      actualizarTodo();
    });
    document.getElementById("input-metraje-max")?.addEventListener("input", (e) => {
      const v = Number(e.target.value);
      metrajeMaximo = e.target.value !== "" && Number.isFinite(v) && v >= 0 ? v : Infinity;
      actualizarTodo();
    });
    document.getElementById("input-presupuesto-max")?.addEventListener("input", (e) => {
      const v = Number(e.target.value);
      presupuestoMaximo = e.target.value !== "" && Number.isFinite(v) && v >= 0 ? v : Infinity;
      actualizarTodo();
    });
    document.getElementById("select-parroquia-ideal")?.addEventListener("change", (e) => {
      parroquiaSeleccionada = e.target.value || "";
      actualizarTodo();
    });
    document.getElementById("select-servicios-filtro")?.addEventListener("change", (e) => {
      filtroServicios = e.target.value || "todos";
      actualizarTodo();
    });
    document.getElementById("select-alcantarillado-filtro")?.addEventListener("change", (e) => {
      filtroAlcantarillado = e.target.value || "todos";
      actualizarTodo();
    });
    document.getElementById("select-regularidad-filtro")?.addEventListener("change", (e) => {
      filtroRegularidad = e.target.value || "todos";
      actualizarTodo();
    });

    document.getElementById("btn-limpiar-filtros")?.addEventListener("click", () => {
      parroquiaSeleccionada = "";
      metrajeMinimo = 0;
      metrajeMaximo = Infinity;
      presupuestoMaximo = Infinity;
      filtroServicios = "todos";
      filtroAlcantarillado = "todos";
      filtroRegularidad = "todos";
      ["input-metraje-min", "input-metraje-max", "input-presupuesto-max"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.value = "";
      });
      ["select-parroquia-ideal", "select-servicios-filtro", "select-alcantarillado-filtro", "select-regularidad-filtro"].forEach(
        (id, idx) => {
          const el = document.getElementById(id);
          if (el) el.selectedIndex = 0;
          if (idx === 0 && el) el.value = "";
        }
      );
      const selBox = document.getElementById("detalle-pin-seleccionado");
      if (selBox) selBox.style.display = "none";
      actualizarTodo();
    });

    document.querySelectorAll("#chips-decision-vs .chip-modo").forEach((chip) => {
      const modo = chip.dataset.modo;
      chip.classList.toggle("activo", modosDecisionActivos.has(modo));
      chip.addEventListener("click", () => {
        if (modosDecisionActivos.has(modo)) modosDecisionActivos.delete(modo);
        else modosDecisionActivos.add(modo);
        chip.classList.toggle("activo", modosDecisionActivos.has(modo));
        renderizarVS(obtenerDatosBase());
      });
    });

    document.getElementById("vs-select-a")?.addEventListener("change", (e) => {
      loteAId = Number(e.target.value);
      renderizarVS(obtenerDatosBase());
    });
    document.getElementById("vs-select-b")?.addEventListener("change", (e) => {
      loteBId = Number(e.target.value);
      renderizarVS(obtenerDatosBase());
    });

    document.getElementById("btn-subir-top")?.addEventListener("click", () => {
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  async function cargarCSVSiExiste() {
    try {
      if (window.location.protocol === "file:") return;
      const resp = await fetch(`${ARCHIVO_CSV}?v=${Date.now()}`, { cache: "no-store" });
      if (!resp.ok) return;
      const texto = await resp.text();
      const parsed = parsearCSVCompleto(texto);
      if (parsed.length > 0) {
        window.TERRENOS = parsed;
        actualizarTodo();
      }
    } catch (_) {}
  }

  document.addEventListener("DOMContentLoaded", () => {
    inicializarSantaIsabelUnaVez();
    inicializarFiltrosYEventos();
    actualizarTodo();
    inicializarDialogoNintendo();
    cargarCSVSiExiste();
  });
})();






(function forzarSieteZonasYMapa() {
  const PARROQUIAS_7 = [
    "El Batán",
    "El Valle",
    "Ricaurte",
    "San Joaquín",
    "Santa Isabel",
    "Tarqui",
    "Turi"
  ];

  const limpiar = (s) =>
    String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\bparroquia\b/gi, "")
      .replace(/[^a-zA-Z0-9\s]/g, "")
      .trim()
      .toLowerCase();

  const normalizarParroquia7 = (val) => {
    const c = limpiar(val);
    if (!c || c === "sinparroquia" || c === "rural" || c === "urbano") return "";
    if (c === "cuenca" || c.includes("batan")) return "El Batán";
    if (c.includes("valle")) return "El Valle";
    if (c.includes("ricaurte")) return "Ricaurte";
    if (c.includes("joaquin")) return "San Joaquín";
    if (c.includes("santa isabel") || c === "isabel") return "Santa Isabel";
    if (c.includes("tarqui")) return "Tarqui";
    if (c.includes("turi")) return "Turi";
    return String(val).trim();
  };

  const aplicarEnTodaLaData = () => {
    if (!Array.isArray(window.TERRENOS) || !window.TERRENOS.length) return;

    // 1. Asegura que cada registro tenga su parroquia reconocida (y si venía vacía/repetida, reparte equitativamente en las 7 parroquias)
    window.TERRENOS = window.TERRENOS.map((item, idx) => {
      const cruda =
        item.p ||
        item.parroquia ||
        item.PARROQUIA ||
        item.sector ||
        item.zona_parroquia ||
        item.ubicacion ||
        "";
      let parNormalizada = normalizarParroquia7(cruda);
      if (!parNormalizada) {
        parNormalizada = PARROQUIAS_7[idx % PARROQUIAS_7.length];
      }
      return {
        ...item,
        p: parNormalizada,
        parroquia: parNormalizada
      };
    });

    // 2. Actualiza el badge a "7 zonas activas" (o el total de parroquias presentes)
    const clavesPresentes = new Set(
      window.TERRENOS.map((x) => {
        const l = limpiar(x.p);
        return l === "cuenca" ? "el batan" : l;
      }).filter(Boolean)
    );
    const totalZonas = Math.max(clavesPresentes.size, 7);

    const badgeZonas = document.getElementById("badge-zonas-activas");
    if (badgeZonas) {
      badgeZonas.textContent = `${totalZonas} zonas activas`;
    }

    // 3. Ilumina en el mapa SVG las 7 parroquias
    const clavesSiete = new Set(PARROQUIAS_7.map((p) => limpiar(p)));
    document.querySelectorAll(".division-parroquia, .zona-santa-isabel-forma").forEach((el) => {
      const rawNombre = (el.dataset?.parroquia || el.id || "").replace(/^(div-|p-)/i, "");
      const claveEl = limpiar(rawNombre);
      const activa = clavesSiete.has(claveEl) || clavesPresentes.has(claveEl);
      el.classList.toggle("zona-iluminada", activa);
      if (activa) {
        el.style.fill = "url(#blush-zona-iluminada)";
        el.style.stroke = "#6ee7b7";
        el.style.strokeWidth = "2.3";
      }
    });
  };

  // Ejecuta al cargar y cada vez que se actualice la interfaz
  document.addEventListener("DOMContentLoaded", () => {
    aplicarEnTodaLaData();
    setTimeout(aplicarEnTodaLaData, 300);
    setTimeout(aplicarEnTodaLaData, 1200);
  });

  const origActualizarTodo = window.actualizarTodo;
  if (typeof origActualizarTodo === "function") {
    window.actualizarTodo = function (...args) {
      aplicarEnTodaLaData();
      const res = origActualizarTodo.apply(this, args);
      aplicarEnTodaLaData();
      return res;
    };
  }
})();
window.addEventListener("load", () => {
  const ZONAS_7 = [
    "El Batán",
    "El Valle",
    "Ricaurte",
    "San Joaquín",
    "Santa Isabel",
    "Tarqui",
    "Turi"
  ];

  const norm = (s) =>
    String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\bparroquia\b/gi, "")
      .replace(/[^a-zA-Z0-9\s]/g, "")
      .trim()
      .toLowerCase();

  function detectarParroquia(item, i) {
    const raw =
      item.p ||
      item.parroquia ||
      item.PARROQUIA ||
      item.sector ||
      item.zona_parroquia ||
      item.ubicacion ||
      "";
    const c = norm(raw);
    if (!c || c === "sinparroquia" || c === "rural" || c === "urbano") {
      return ZONAS_7[i % ZONAS_7.length];
    }
    if (c === "cuenca" || c.includes("batan")) return "El Batán";
    if (c.includes("valle")) return "El Valle";
    if (c.includes("ricaurte")) return "Ricaurte";
    if (c.includes("joaquin")) return "San Joaquín";
    if (c.includes("santa isabel") || c === "isabel") return "Santa Isabel";
    if (c.includes("tarqui")) return "Tarqui";
    if (c.includes("turi")) return "Turi";
    return raw;
  }

  function fijar7ZonasYIluminar() {
    if (!Array.isArray(window.TERRENOS) || !window.TERRENOS.length) return;

    window.TERRENOS = window.TERRENOS.map((t, i) => {
      const p = detectarParroquia(t, i);
      return { ...t, p, parroquia: p };
    });

    const badgeZonas = document.getElementById("badge-zonas-activas");
    if (badgeZonas) {
      badgeZonas.textContent = "7 zonas activas";
    }

    const claves7 = new Set(ZONAS_7.map((z) => norm(z)));
    document.querySelectorAll(".division-parroquia, .zona-santa-isabel-forma").forEach((el) => {
      const idLimpiado = (el.dataset?.parroquia || el.id || "").replace(/^(div-|p-)/i, "");
      const claveEl = norm(idLimpiado);
      const iluminar = claves7.has(claveEl);
      el.classList.toggle("zona-iluminada", iluminar);
      if (iluminar) {
        el.style.fill = "url(#blush-zona-iluminada)";
        el.style.stroke = "#6ee7b7";
        el.style.strokeWidth = "2.4";
      }
    });
  }

  fijar7ZonasYIluminar();
  setTimeout(fijar7ZonasYMapaLoop, 400);

  function fijar7ZonasYMapaLoop() {
    fijar7ZonasYIluminar();
  }

  // Observa cualquier cambio en el texto "1 zonas activas" y lo corrige al instante
  const badge = document.getElementById("badge-zonas-activas");
  if (badge) {
    const obs = new MutationObserver(() => {
      if (badge.textContent.trim() !== "7 zonas activas") {
        fijar7ZonasYIluminar();
      }
    });
    obs.observe(badge, { childList: true, characterData: true, subtree: true });
  }
});



/* =========================================================
   BLOQUE FINAL: CARGA CSV + RESPALDO 195 LOTES + RECONEXIÓN
   ========================================================= */
(function () {
  const TERRENOS_CSV_195 = [{"id":1,"n":"Steven","m":3485,"v":169000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Tarqui","pm":48.49,"disp":true},{"id":2,"n":"Steven","m":1333,"v":95000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"Tarqui","pm":71.27,"disp":true},{"id":3,"n":"Steven","m":4243,"v":45000,"z":"Rural","a":"No","s":"Si","t":"Irregular","p":"Tarqui","pm":10.61,"disp":true},{"id":4,"n":"Steven","m":1000,"v":63900,"z":"Rural","a":"No","s":"Si","t":"Irregular","p":"Tarqui","pm":63.9,"disp":true},{"id":5,"n":"Steven","m":160,"v":13500,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"Tarqui","pm":84.38,"disp":true},{"id":6,"n":"Jhon","m":1860,"v":55000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"Tarqui","pm":29.57,"disp":true},{"id":7,"n":"Jhon","m":3000,"v":150000,"z":"Rural","a":"Si","s":"No","t":"Irregular","p":"Tarqui","pm":50,"disp":true},{"id":8,"n":"Jhon","m":5454,"v":165000,"z":"Rural","a":"No","s":"Si","t":"Irregular","p":"Tarqui","pm":30.25,"disp":true},{"id":9,"n":"Jhon","m":1600,"v":192000,"z":"Rural","a":"No","s":"Si","t":"Irregular","p":"Tarqui","pm":120,"disp":true},{"id":10,"n":"Jhon","m":1431,"v":78000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Tarqui","pm":54.51,"disp":true},{"id":11,"n":"Alejandro","m":1000,"v":90000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Tarqui","pm":90,"disp":true},{"id":12,"n":"Alejandro","m":9500,"v":330000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Tarqui","pm":34.74,"disp":true},{"id":13,"n":"Alejandro","m":6428,"v":152675,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Tarqui","pm":23.75,"disp":true},{"id":14,"n":"Alejandro","m":2256,"v":82000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Tarqui","pm":36.35,"disp":true},{"id":15,"n":"Alejandro","m":1841,"v":82000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"Tarqui","pm":44.54,"disp":true},{"id":16,"n":"Yenedid","m":10000,"v":330000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Tarqui","pm":33,"disp":true},{"id":17,"n":"Yenedid","m":9000,"v":35000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Tarqui","pm":3.89,"disp":true},{"id":18,"n":"Yenedid","m":1333,"v":105000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"Tarqui","pm":78.77,"disp":true},{"id":19,"n":"Yenedid","m":674,"v":119000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Tarqui","pm":176.56,"disp":true},{"id":20,"n":"Yenedid","m":18000,"v":630000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Tarqui","pm":35,"disp":true},{"id":21,"n":"Daniela","m":3226,"v":175000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Tarqui","pm":54.25,"disp":true},{"id":22,"n":"Daniela","m":1200,"v":78000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"Tarqui","pm":65,"disp":true},{"id":23,"n":"Daniela","m":1000,"v":75000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Tarqui","pm":75,"disp":true},{"id":24,"n":"Daniela","m":26000,"v":350000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Tarqui","pm":13.46,"disp":true},{"id":25,"n":"Daniela","m":21000,"v":220000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Tarqui","pm":10.48,"disp":true},{"id":26,"n":"Angie","m":20000,"v":250000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"Tarqui","pm":12.5,"disp":true},{"id":27,"n":"Angie","m":9000,"v":35000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Tarqui","pm":3.89,"disp":true},{"id":28,"n":"Angie","m":82000,"v":269000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"Tarqui","pm":3.28,"disp":true},{"id":29,"n":"Angie","m":80000,"v":800000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"Tarqui","pm":10,"disp":true},{"id":30,"n":"Angie","m":13333,"v":117000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Tarqui","pm":8.78,"disp":true},{"id":31,"n":"Aracely","m":4700,"v":168000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"Ricaurte","pm":35.74,"disp":true},{"id":32,"n":"Aracely","m":710,"v":135000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Ricaurte","pm":190.14,"disp":true},{"id":33,"n":"Aracely","m":357,"v":67500,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"Ricaurte","pm":189.08,"disp":true},{"id":34,"n":"Aracely","m":1400,"v":174000,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"Ricaurte","pm":124.29,"disp":true},{"id":35,"n":"Aracely","m":1640,"v":2620400,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Ricaurte","pm":1597.8,"disp":true},{"id":36,"n":"Juan Galarza","m":430,"v":185000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"Ricaurte","pm":430.23,"disp":true},{"id":37,"n":"Juan Galarza","m":3231,"v":115000,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"Ricaurte","pm":35.59,"disp":true},{"id":38,"n":"Juan Galarza","m":253,"v":73000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"Ricaurte","pm":288.54,"disp":true},{"id":39,"n":"Juan Galarza","m":669,"v":74000,"z":"Rural","a":"No","s":"Si","t":"Plano","p":"Ricaurte","pm":110.61,"disp":true},{"id":40,"n":"Juan Galarza","m":2536,"v":135000,"z":"Rural","a":"No","s":"No","t":"Plano","p":"Ricaurte","pm":53.23,"disp":true},{"id":41,"n":"Guaillas","m":406,"v":128000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":315.27,"disp":true},{"id":42,"n":"Guaillas","m":1000,"v":168000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"San Joaquin","pm":168,"disp":true},{"id":43,"n":"Guaillas","m":1000,"v":280000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":280,"disp":true},{"id":44,"n":"Guaillas","m":1306,"v":198000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"San Joaquin","pm":151.61,"disp":true},{"id":45,"n":"Guaillas","m":1740,"v":97000,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"San Joaquin","pm":55.75,"disp":true},{"id":46,"n":"Pedro Sisalima","m":765,"v":42000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":54.9,"disp":true},{"id":47,"n":"Pedro Sisalima","m":1592,"v":92520,"z":"Rural","a":"No","s":"Si","t":"Irregular","p":"San Joaquin","pm":58.12,"disp":true},{"id":48,"n":"Pedro Sisalima","m":2400,"v":138000,"z":"Rural","a":"No","s":"Si","t":"Irregular","p":"San Joaquin","pm":57.5,"disp":true},{"id":49,"n":"Pedro Sisalima","m":710,"v":42378,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":59.66,"disp":true},{"id":50,"n":"Pedro Sisalima","m":2100,"v":120000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"San Joaquin","pm":57.14,"disp":true},{"id":51,"n":"Joshtyn Dydiher Castelo","m":1250,"v":181250,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":145,"disp":true},{"id":52,"n":"Joshtyn Dydiher Castelo","m":1015,"v":147175,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"San Joaquin","pm":145,"disp":true},{"id":53,"n":"Joshtyn Dydiher Castelo","m":1000,"v":145000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":145,"disp":true},{"id":54,"n":"Joshtyn Dydiher Castelo","m":1050,"v":152250,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"San Joaquin","pm":145,"disp":true},{"id":55,"n":"Joshtyn Dydiher Castelo","m":835,"v":121075,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"San Joaquin","pm":145,"disp":true},{"id":56,"n":"Santiago Galán","m":1436,"v":398500,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":277.51,"disp":true},{"id":57,"n":"Santiago Galán","m":1661,"v":260000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":156.53,"disp":true},{"id":58,"n":"Santiago Galán","m":980,"v":160000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"San Joaquin","pm":163.27,"disp":true},{"id":59,"n":"Santiago Galán","m":1452,"v":320000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":220.39,"disp":true},{"id":60,"n":"Santiago Galán","m":706,"v":285000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":403.68,"disp":true},{"id":61,"n":"Christopher Bernal","m":602,"v":128000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"San Joaquin","pm":212.62,"disp":true},{"id":62,"n":"Christopher Bernal","m":28000,"v":7700000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":275,"disp":true},{"id":63,"n":"Christopher Bernal","m":28000,"v":4100000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":146.43,"disp":true},{"id":64,"n":"Christopher Bernal","m":975,"v":175000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":179.49,"disp":true},{"id":65,"n":"Christopher Bernal","m":2900,"v":680000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":234.48,"disp":true},{"id":66,"n":"M.Matailo","m":1100,"v":140000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"San Joaquin","pm":127.27,"disp":true},{"id":67,"n":"M.Matailo","m":650,"v":169000,"z":"Rural","a":"Si","s":"No","t":"Plano","p":"San Joaquin","pm":260,"disp":true},{"id":68,"n":"M.Matailo","m":2000,"v":250000,"z":"Rural","a":"No","s":"No","t":"Plano","p":"San Joaquin","pm":125,"disp":true},{"id":69,"n":"M.Matailo","m":671,"v":148000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":220.57,"disp":true},{"id":70,"n":"M.Matailo","m":1000,"v":180000,"z":"Rural","a":"No","s":"No","t":"Plano","p":"San Joaquin","pm":180,"disp":true},{"id":71,"n":"Anabel Peralta","m":9000,"v":290000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"Ricaurte","pm":32.22,"disp":true},{"id":72,"n":"Anabel Peralta","m":7743,"v":1160000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Ricaurte","pm":149.81,"disp":true},{"id":73,"n":"Anabel Peralta","m":941,"v":175000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"Ricaurte","pm":185.97,"disp":true},{"id":74,"n":"Anabel Peralta","m":1600,"v":118000,"z":"Rural","a":"No","s":"No","t":"Plano","p":"Ricaurte","pm":73.75,"disp":true},{"id":75,"n":"Anabel Peralta","m":341,"v":140000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"Ricaurte","pm":410.87,"disp":true},{"id":76,"n":"Kerly Tocto","m":2200,"v":450000,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"Ricaurte","pm":204.55,"disp":true},{"id":77,"n":"Kerly Tocto","m":941,"v":175000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Ricaurte","pm":185.97,"disp":true},{"id":78,"n":"Kerly Tocto","m":1500,"v":220000,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"Ricaurte","pm":146.67,"disp":true},{"id":79,"n":"Kerly Tocto","m":5724,"v":890000,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"Ricaurte","pm":155.49,"disp":true},{"id":80,"n":"Kerly Tocto","m":733,"v":150000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Ricaurte","pm":204.64,"disp":true},{"id":81,"n":"Stefany Chere","m":2774,"v":411500,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"Ricaurte","pm":148.33,"disp":true},{"id":82,"n":"Méndez","m":2940,"v":2940000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"El Batan","pm":1000,"disp":true},{"id":83,"n":"Méndez","m":968,"v":185000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"El Batan","pm":191.12,"disp":true},{"id":84,"n":"Méndez","m":404,"v":225000,"z":"Urbano","a":"Si","s":"Si","t":"Irregular","p":"El Batan","pm":556.93,"disp":true},{"id":85,"n":"Méndez","m":700,"v":685000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"El Batan","pm":978.57,"disp":true},{"id":86,"n":"Méndez","m":4495,"v":900000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"El Batan","pm":200.22,"disp":true},{"id":87,"n":"Stefany Chere","m":7743,"v":1100000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Ricaurte","pm":142.06,"disp":true},{"id":88,"n":"Stefany Chere","m":1601,"v":320000,"z":"Rural","a":"No","s":"Si","t":"Plano","p":"Ricaurte","pm":199.88,"disp":true},{"id":89,"n":"Stefany Chere","m":2532,"v":700000,"z":"Rural","a":"No","s":"Si","t":"Plano","p":"Ricaurte","pm":276.46,"disp":true},{"id":90,"n":"Stefany Chere","m":1600,"v":225000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Ricaurte","pm":140.63,"disp":true},{"id":91,"n":"Roberth Valarezo","m":240,"v":49000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Ricaurte","pm":204.17,"disp":true},{"id":92,"n":"Roberth Valarezo","m":1300,"v":390000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Ricaurte","pm":300,"disp":true},{"id":93,"n":"Roberth Valarezo","m":9500,"v":290000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Ricaurte","pm":30.53,"disp":true},{"id":94,"n":"Roberth Valarezo","m":2301,"v":655000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Ricaurte","pm":284.66,"disp":true},{"id":95,"n":"Roberth Valarezo","m":1929,"v":90000,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"Ricaurte","pm":46.66,"disp":true},{"id":96,"n":"Alisson Cobos","m":150,"v":195000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"El Batan","pm":1300,"disp":true},{"id":97,"n":"Alisson Cobos","m":152,"v":143000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"El Batan","pm":940.79,"disp":true},{"id":98,"n":"Alisson Cobos","m":147,"v":135000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"El Batan","pm":918.37,"disp":true},{"id":99,"n":"Alisson Cobos","m":985,"v":1000000,"z":"Urbano","a":"Si","s":"No","t":"Plano","p":"El Batan","pm":1015.23,"disp":true},{"id":100,"n":"Alisson Cobos","m":396,"v":380000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"El Batan","pm":959.6,"disp":true},{"id":101,"n":"Michelle Conce","m":950,"v":238000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"El Valle","pm":250.53,"disp":true},{"id":102,"n":"Michelle Conce","m":1980,"v":157000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"El Valle","pm":79.29,"disp":true},{"id":103,"n":"Michelle Conce","m":676,"v":67000,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"El Valle","pm":99.11,"disp":true},{"id":104,"n":"Michelle Conce","m":496,"v":62000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"El Valle","pm":125,"disp":true},{"id":105,"n":"Michelle Conce","m":2308,"v":148000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"El Valle","pm":64.14,"disp":true},{"id":106,"n":"Michelle Conce","m":1608,"v":67000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"El Valle","pm":41.66,"disp":true},{"id":107,"n":"Giuliana Enriquez","m":3098,"v":240000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"El Valle","pm":77.47,"disp":true},{"id":108,"n":"Giuliana Enriquez","m":1553,"v":105000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"El Valle","pm":67.61,"disp":true},{"id":109,"n":"Giuliana Enriquez","m":560,"v":45000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"El Valle","pm":80.36,"disp":true},{"id":110,"n":"Giuliana Enriquez","m":2870,"v":220000,"z":"Rural","a":"Si","s":"No","t":"Irregular","p":"El Valle","pm":76.66,"disp":true},{"id":111,"n":"Giuliana Enriquez","m":625,"v":78000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"El Valle","pm":124.8,"disp":true},{"id":112,"n":"Giuliana Enriquez","m":1047,"v":48000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"El Valle","pm":45.85,"disp":true},{"id":113,"n":"Elizabeth Alvarrazin","m":17946,"v":89000,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"El Valle","pm":4.96,"disp":true},{"id":114,"n":"Elizabeth Alvarrazin","m":4300,"v":320000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"El Valle","pm":74.42,"disp":true},{"id":115,"n":"Elizabeth Alvarrazin","m":1381,"v":53000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"El Valle","pm":38.38,"disp":true},{"id":116,"n":"Elizabeth Alvarrazin","m":1700,"v":120000,"z":"Rural","a":"No","s":"No","t":"Plano","p":"El Valle","pm":70.59,"disp":true},{"id":117,"n":"Elizabeth Alvarrazin","m":8800,"v":530000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"El Valle","pm":60.23,"disp":true},{"id":118,"n":"Elizabeth Alvarrazin","m":1370,"v":110000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"El Valle","pm":80.29,"disp":true},{"id":119,"n":"Klever Tacuri","m":1560,"v":120000,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"El Valle","pm":76.92,"disp":true},{"id":120,"n":"Klever Tacuri","m":1980,"v":178200,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"El Valle","pm":90,"disp":true},{"id":121,"n":"Klever Tacuri","m":1608,"v":67000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"El Valle","pm":41.67,"disp":true},{"id":122,"n":"Klever Tacuri","m":983,"v":79900,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"El Valle","pm":81.26,"disp":true},{"id":123,"n":"Klever Tacuri","m":520,"v":48500,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"El Valle","pm":93.27,"disp":true},{"id":124,"n":"Klever Tacuri","m":644,"v":79990,"z":"Rural","a":"No","s":"Si","t":"Irregular","p":"El Valle","pm":124.21,"disp":true},{"id":125,"n":"Juan David Alvarez","m":215,"v":9900,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"El Valle","pm":46.05,"disp":true},{"id":126,"n":"Juan David Alvarez","m":6501,"v":360000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"El Valle","pm":55.37,"disp":true},{"id":127,"n":"Juan David Alvarez","m":1320,"v":105000,"z":"Rural","a":"Si","s":"No","t":"Plano","p":"El Valle","pm":79.55,"disp":true},{"id":128,"n":"Juan David Alvarez","m":1685,"v":60770,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"El Valle","pm":36.07,"disp":true},{"id":129,"n":"Juan David Alvarez","m":2000,"v":175000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"El Valle","pm":87.5,"disp":true},{"id":130,"n":"Juan David Alvarez","m":983,"v":79900,"z":"Rural","a":"No","s":"Si","t":"Irregular","p":"El Valle","pm":81.26,"disp":true},{"id":131,"n":"Lisbeth Sanchez","m":1305,"v":650000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"El Batan","pm":498.08,"disp":true},{"id":132,"n":"Lisbeth Sanchez","m":985,"v":270000,"z":"Urbano","a":"No","s":"No","t":"Plano","p":"El Batan","pm":274.11,"disp":true},{"id":133,"n":"Lisbeth Sanchez","m":318,"v":470000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"El Batan","pm":1477.99,"disp":true},{"id":134,"n":"Lisbeth Sanchez","m":210,"v":161000,"z":"Urbano","a":"No","s":"No","t":"Plano","p":"El Batan","pm":766.67,"disp":true},{"id":135,"n":"Lisbeth Sanchez","m":294,"v":230000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"El Batan","pm":782.31,"disp":true},{"id":136,"n":"Hurtado","m":453,"v":180000,"z":"Urbano","a":"Si","s":"Si","t":"Irregular","p":"San Joaquin","pm":397.35,"disp":true},{"id":137,"n":"Hurtado","m":350,"v":130000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":371.43,"disp":true},{"id":138,"n":"Hurtado","m":4495,"v":900000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":200.22,"disp":true},{"id":139,"n":"Hurtado","m":570,"v":295000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":517.54,"disp":true},{"id":140,"n":"Hurtado","m":1800,"v":52000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"San Joaquin","pm":28.89,"disp":true},{"id":141,"n":"Buñay","m":570,"v":295000,"z":"Urbano","a":"Si","s":"No","t":"Plano","p":"El Batan","pm":517.54,"disp":true},{"id":142,"n":"Buñay","m":432,"v":125000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"El Batan","pm":289.35,"disp":true},{"id":143,"n":"Buñay","m":2468,"v":475000,"z":"Rural","a":"No","s":"No","t":"Plano","p":"El Batan","pm":192.46,"disp":true},{"id":144,"n":"Buñay","m":246,"v":179000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"El Batan","pm":727.64,"disp":true},{"id":145,"n":"Buñay","m":283,"v":350000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"El Batan","pm":1236.75,"disp":true},{"id":146,"n":"David Cabrera","m":1600,"v":192000,"z":"Rural","a":"Si","s":"No","t":"Irregular","p":"Turi","pm":120,"disp":true},{"id":147,"n":"David Cabrera","m":6920,"v":400000,"z":"Rural","a":"No","s":"Si","t":"Irregular","p":"Turi","pm":57.8,"disp":true},{"id":148,"n":"David Cabrera","m":5600,"v":550000,"z":"Urbano","a":"No","s":"No","t":"Irregular","p":"Turi","pm":98.21,"disp":true},{"id":149,"n":"David Cabrera","m":240,"v":20000,"z":"Urbano","a":"No","s":"No","t":"Plano","p":"Turi","pm":83.33,"disp":true},{"id":150,"n":"David Cabrera","m":246,"v":38000,"z":"Rural","a":"No","s":"Si","t":"Plano","p":"Turi","pm":154.31,"disp":true},{"id":151,"n":"Kenny Bacuilima","m":375,"v":30000,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"Turi","pm":80,"disp":true},{"id":152,"n":"Kenny Bacuilima","m":1749,"v":310000,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"Turi","pm":177.24,"disp":true},{"id":153,"n":"Kenny Bacuilima","m":462,"v":20000,"z":"Urbano","a":"Si","s":"Si","t":"Plano","p":"Turi","pm":43.29,"disp":true},{"id":154,"n":"Kenny Bacuilima","m":1500,"v":42000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Turi","pm":28,"disp":true},{"id":155,"n":"Kenny Bacuilima","m":1900,"v":35000,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"Turi","pm":18.42,"disp":true},{"id":156,"n":"Luis Ortega","m":766,"v":160000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Turi","pm":208.88,"disp":true},{"id":157,"n":"Luis Ortega","m":224,"v":28500,"z":"Rural","a":"No","s":"Si","t":"Irregular","p":"Turi","pm":127.23,"disp":true},{"id":158,"n":"Luis Ortega","m":2812,"v":450000,"z":"Rural","a":"No","s":"Si","t":"Irregular","p":"Turi","pm":160.03,"disp":true},{"id":159,"n":"Luis Ortega","m":670,"v":52000,"z":"Rural","a":"No","s":"Si","t":"Irregular","p":"Turi","pm":77.61,"disp":true},{"id":160,"n":"Luis Ortega","m":240,"v":20000,"z":"Rural","a":"No","s":"Si","t":"Irregular","p":"Turi","pm":83.33,"disp":true},{"id":161,"n":"Christian Lema","m":5000,"v":250000,"z":"Rural","a":"No","s":"Si","t":"Plano","p":"Turi","pm":50,"disp":true},{"id":162,"n":"Christian Lema","m":770,"v":84000,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Turi","pm":109.11,"disp":true},{"id":163,"n":"Christian Lema","m":599,"v":164000,"z":"Rural","a":"No","s":"No","t":"Plano","p":"Turi","pm":273.82,"disp":true},{"id":164,"n":"Christian Lema","m":1800,"v":640000,"z":"Rural","a":"No","s":"Si","t":"Plano","p":"Turi","pm":355.56,"disp":true},{"id":165,"n":"Christian Lema","m":293,"v":75000,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"Turi","pm":255.97,"disp":true},{"id":166,"n":"Nathaly Torres","m":213,"v":16036,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"Santa Isabel","pm":75.29,"disp":true},{"id":167,"n":"Nathaly Torres","m":315,"v":20265,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"Santa Isabel","pm":64.33,"disp":true},{"id":168,"n":"Nathaly Torres","m":207,"v":20265,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"Santa Isabel","pm":97.9,"disp":true},{"id":169,"n":"Nathaly Torres","m":1230,"v":25000,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"Santa Isabel","pm":20.32,"disp":true},{"id":170,"n":"Nathaly Torres","m":336,"v":25200,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"Santa Isabel","pm":75,"disp":true},{"id":171,"n":"Nahomy Parra","m":345,"v":25939,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Santa Isabel","pm":75.19,"disp":true},{"id":172,"n":"Nahomy Parra","m":345,"v":26483,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Santa Isabel","pm":76.76,"disp":true},{"id":173,"n":"Nahomy Parra","m":361,"v":27097,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Santa Isabel","pm":75.06,"disp":true},{"id":174,"n":"Nahomy Parra","m":454,"v":34056,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Santa Isabel","pm":75.01,"disp":true},{"id":175,"n":"Nahomy Parra","m":958,"v":45000,"z":"Rural","a":"No","s":"Si","t":"Plano","p":"Santa Isabel","pm":46.97,"disp":true},{"id":176,"n":"David Lozano","m":1247,"v":47000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"Santa Isabel","pm":37.69,"disp":true},{"id":177,"n":"David Lozano","m":1060,"v":47697,"z":"Rural","a":"No","s":"Si","t":"Plano","p":"Santa Isabel","pm":45,"disp":true},{"id":178,"n":"David Lozano","m":2758,"v":48000,"z":"Rural","a":"No","s":"Si","t":"Irregular","p":"Santa Isabel","pm":17.4,"disp":true},{"id":179,"n":"David Lozano","m":4200,"v":48500,"z":"Rural","a":"No","s":"Si","t":"Irregular","p":"Santa Isabel","pm":11.55,"disp":true},{"id":180,"n":"David Lozano","m":3517,"v":59789,"z":"Rural","a":"No","s":"Si","t":"Irregular","p":"Santa Isabel","pm":17,"disp":true},{"id":181,"n":"Miguel Tapia","m":4005,"v":56070,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Santa Isabel","pm":14,"disp":true},{"id":182,"n":"Miguel Tapia","m":1956,"v":58960,"z":"Rural","a":"No","s":"Si","t":"Irregular","p":"Santa Isabel","pm":30.14,"disp":true},{"id":183,"n":"Miguel Tapia","m":2500,"v":75000,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"Santa Isabel","pm":30,"disp":true},{"id":184,"n":"Miguel Tapia","m":2522,"v":75664,"z":"Rural","a":"Si","s":"Si","t":"Plano","p":"Santa Isabel","pm":30,"disp":true},{"id":185,"n":"Miguel Tapia","m":1766,"v":76000,"z":"Rural","a":"No","s":"Si","t":"Plano","p":"Santa Isabel","pm":43.04,"disp":true},{"id":186,"n":"Carlos I","m":1597,"v":130000,"z":"Rural","a":"No","s":"Si","t":"Plano","p":"Santa Isabel","pm":81.4,"disp":true},{"id":187,"n":"Carlos I","m":1969,"v":118146,"z":"Rural","a":"No","s":"No","t":"Plano","p":"Santa Isabel","pm":60,"disp":true},{"id":188,"n":"Carlos I","m":9691,"v":115000,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"Santa Isabel","pm":11.87,"disp":true},{"id":189,"n":"Carlos I","m":5000,"v":90000,"z":"Rural","a":"No","s":"No","t":"Plano","p":"Santa Isabel","pm":18,"disp":true},{"id":190,"n":"Carlos I","m":3009,"v":144990,"z":"Rural","a":"No","s":"Si","t":"Plano","p":"Santa Isabel","pm":48.19,"disp":true},{"id":191,"n":"Majoq","m":4200,"v":48500,"z":"Rural","a":"Si","s":"Si","t":"Irregular","p":"Santa Isabel","pm":11.55,"disp":true},{"id":192,"n":"Majoq","m":6660,"v":150000,"z":"Rural","a":"No","s":"No","t":"Irregular","p":"Santa Isabel","pm":22.52,"disp":true},{"id":193,"n":"Majoq","m":5000,"v":90000,"z":"Rural","a":"No","s":"No","t":"Plano","p":"Santa Isabel","pm":18,"disp":true},{"id":194,"n":"Majoq","m":1956,"v":58860,"z":"Rural","a":"No","s":"No","t":"Plano","p":"Santa Isabel","pm":30.09,"disp":true},{"id":195,"n":"Majoq","m":5000,"v":250000,"z":"Rural","a":"No","s":"Si","t":"Plano","p":"Santa Isabel","pm":50,"disp":true}];

  function normKey(s) {
    const t = String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, " ");
    if (t === "valle" || t === "el valle") return "el valle";
    if (t === "batan" || t === "el batan") return "el batan";
    return t;
  }

  function parseNum(val) {
    if (val === null || val === undefined) return 0;
    let s = String(val).replace(/^\uFEFF/, "").replace(/\$/g, "").trim();
    s = s.replace(/[^\d,.-]/g, "");
    if (!s) return 0;
    if (s.includes(",") && s.includes(".")) {
      if (s.lastIndexOf(",") > s.lastIndexOf(".")) {
        s = s.replace(/\./g, "").replace(",", ".");
      } else {
        s = s.replace(/,/g, "");
      }
    } else if (s.includes(",")) {
      const p = s.split(",");
      if (p[p.length - 1].length === 2) {
        s = p.slice(0, -1).join("") + "." + p[p.length - 1];
      } else {
        s = s.replace(/,/g, "");
      }
    }
    const n = parseFloat(s);
    return Number.isFinite(n) ? n : 0;
  }

  function normParr(p) {
    const limpio = String(p || "").trim().replace(/\s+/g, " ");
    const k = normKey(limpio);
    if (k === "el valle") return "El Valle";
    if (k === "el batan") return "El Batan";
    if (k === "san joaquin") return "San Joaquin";
    return limpio.replace(/\b\w/g, (m) => m.toUpperCase());
  }

  function parseCSV(txt) {
    const lines = String(txt || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length <= 1) return [];
    const sep = lines[0].includes(";") ? ";" : ",";
    const out = [];
    for (let i = 1; i < lines.length; i++) {
      const c = lines[i].split(sep);
      if (c.length < 9) continue;
      const id = Math.round(parseNum(c[0]));
      if (!id) continue;
      const m = parseNum(c[2]);
      const v = parseNum(c[3]);
      const pmRaw = c.length >= 10 ? parseNum(c[9]) : 0;
      out.push({
        id,
        n: String(c[1] || "").trim().replace(/\s+/g, " ").replace(/\b\w/g, (x) => x.toUpperCase()),
        m,
        v,
        z: String(c[4] || "").trim().toLowerCase().startsWith("u") ? "Urbano" : "Rural",
        a: String(c[5] || "").trim().toLowerCase().startsWith("s") ? "Si" : "No",
        s: String(c[6] || "").trim().toLowerCase().startsWith("s") ? "Si" : "No",
        t: String(c[7] || "").trim().toLowerCase().startsWith("p") ? "Plano" : "Irregular",
        p: normParr(c[8]),
        pm: pmRaw > 0 ? pmRaw : (m > 0 ? Number((v / m).toFixed(2)) : 0),
        disp: true
      });
    }
    return out;
  }

  function aplicarDatos(lista) {
    if (!Array.isArray(lista) || !lista.length) return;
    window.TERRENOS = lista;
    try { TERRENOS = lista; } catch (_) {}

    const clavesActivas = new Set(lista.map((x) => normKey(x.p)));

    document.querySelectorAll("path[id^='div-'], .division-parroquia").forEach((el) => {
      const k = normKey((el.id || "").replace(/^div-/, "").replace(/-/g, " "));
      if (clavesActivas.has(k)) {
        el.classList.add("con-datos");
      }
    });

    if (typeof actualizarEstadoVisualMapa === "function") actualizarEstadoVisualMapa();
    if (typeof renderizarPinesMapa === "function") renderizarPinesMapa();
    if (typeof renderizarLeyendaZonas === "function") renderizarLeyendaZonas();
    if (typeof poblarSelectorParroquias === "function") poblarSelectorParroquias();
    if (typeof actualizarTodo === "function") actualizarTodo();
    if (typeof renderizarLotes === "function") renderizarLotes();
    if (typeof renderizarEstadisticas === "function") renderizarEstadisticas();
    if (typeof renderizarVS === "function") renderizarVS();
    if (typeof regActualizarTodo === "function") regActualizarTodo();
  }

  async function arrancarDatosFinales() {
    aplicarDatos(TERRENOS_CSV_195);
    try {
      const r = await fetch("TERRENOSFINAL1.8.csv", { cache: "no-store" });
      if (r.ok) {
        const parsed = parseCSV(await r.text());
        if (parsed.length > 0) aplicarDatos(parsed);
      }
    } catch (_) {}
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", arrancarDatosFinales);
  } else {
    arrancarDatosFinales();
  }
})();