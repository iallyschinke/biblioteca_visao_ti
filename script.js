import * as pdfjsLib from "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.0.269/build/pdf.min.mjs";

pdfjsLib.GlobalWorkerOptions.workerSrc =
  "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.0.269/build/pdf.worker.min.mjs";

const books = {
  duna: {
    title: "Duna",
    author: "Frank Herbert",
    file: "books/duna.pdf",
    fileLabel: "duna.pdf",
    theme: "theme-duna",
    badge: "ARRAKIS • DESERTO",
    heading: "ARQUIVO: DUNA",
    subtitle: "O leitor assumiu uma interface inspirada em um mundo desértico.",
    symbol: "DUNA",
    coverLabel: "ARRAKIS • FRANK HERBERT"
  },

  got: {
    title: "Game of Thrones",
    author: "George R. R. Martin",
    file: "books/game-of-thrones.pdf",
    fileLabel: "game-of-thrones.pdf",
    theme: "theme-got",
    badge: "O NORTE • INVERNO",
    heading: "ARQUIVO: GAME OF THRONES",
    subtitle: "A interface foi tomada pelo frio, neve e tons de aço.",
    symbol: "GOT",
    coverLabel: "A SONG OF ICE AND FIRE"
  },

  androides: {
    title: "O Caçador de Andróides",
    author: "Philip K. Dick",
    file: "books/o-cacador-de-androides.pdf",
    fileLabel: "o-cacador-de-androides.pdf",
    theme: "theme-androides",
    badge: "NEON • FUTURO",
    heading: "ARQUIVO: O CAÇADOR DE ANDRÓIDES",
    subtitle: "A biblioteca assumiu uma estética futurista, urbana e tecnológica.",
    symbol: "N6",
    coverLabel: "PHILIP K. DICK • NEXUS"
  }
};

const body = document.body;
const rows = [...document.querySelectorAll(".book-row")];
const modules = [...document.querySelectorAll(".module")];
const fictionFolder = document.getElementById("fictionFolder");
const fictionBooks = document.getElementById("fictionBooks");

const pageTitle = document.getElementById("pageTitle");
const pageSubtitle = document.getElementById("pageSubtitle");
const themeBadge = document.getElementById("themeBadge");
const bookTitle = document.getElementById("bookTitle");
const bookAuthor = document.getElementById("bookAuthor");
const bookFile = document.getElementById("bookFile");
const coverSymbol = document.getElementById("coverSymbol");
const coverLabel = document.getElementById("coverLabel");
const readerStatus = document.getElementById("readerStatus");
const readerPanel = document.querySelector(".reader-panel");
const canvasReader = document.getElementById("canvasReader");
const canvasStage = document.getElementById("canvasStage");
const pdfPages = document.getElementById("pdfPages");
const pdfLoading = document.getElementById("pdfLoading");
const pageIndicator = document.getElementById("pageIndicator");
const zoomOutButton = document.getElementById("zoomOut");
const zoomInButton = document.getElementById("zoomIn");
const zoomValueButton = document.getElementById("zoomValue");
const search = document.getElementById("search");
const toast = document.getElementById("toast");

let currentBookKey = "duna";
let pdfLoaded = false;
let pdfDocument = null;
let currentPageNumber = 1;
let currentPdfUrl = null;
let pageObserver = null;
let pagePositionObserver = null;
let renderGeneration = 0;
const activeRenderTasks = new Map();

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;
let pdfZoom = 1;

let toastTimer;

function notify(message) {
  toast.textContent = message;
  toast.style.display = "block";

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.style.display = "none";
  }, 1900);
}

function applyTheme(themeClass) {
  body.classList.remove("theme-home", "theme-duna", "theme-got", "theme-androides");
  body.classList.add(themeClass);
}

function selectBook(key, autoOpen = true) {
  const book = books[key];
  if (!book) return;

  currentBookKey = key;
  pdfZoom = 1;
  updateZoomControls();

  rows.forEach(row => {
    row.classList.toggle("selected", row.dataset.book === key);
  });

  applyTheme(book.theme);

  pageTitle.textContent = book.heading;
  pageSubtitle.textContent = book.subtitle;
  themeBadge.textContent = book.badge;

  bookTitle.textContent = book.title;
  bookAuthor.textContent = book.author;
  bookFile.textContent = book.fileLabel;
  coverSymbol.textContent = book.symbol;
  coverLabel.textContent = book.coverLabel;
  readerStatus.textContent = `${book.title} selecionado`;

  if (autoOpen) {
    openPdf();
  } else {
    pdfLoaded = false;
    clearCanvasReader();
    readerPanel.classList.remove("reading");
  }

  syncEditorToCurrentTheme();
  notify(`${book.title} selecionado`);
}

async function openPdf() {
  const book = books[currentBookKey];

  clearCanvasReader(false);
  readerPanel.classList.add("reading");
  canvasReader.classList.add("loading");
  readerStatus.textContent = `Carregando: ${book.title}`;

  const generation = ++renderGeneration;

  try {
    currentPdfUrl = book.file;

    pdfDocument = await pdfjsLib.getDocument({
      url: encodeURI(book.file),
      disableAutoFetch: false,
      disableStream: false
    }).promise;

    if (generation !== renderGeneration) return;

    pdfLoaded = true;
    currentPageNumber = 1;

    buildContinuousPages();
    setupLazyPageRendering();
    setupCurrentPageTracking();

    // Renderiza imediatamente as primeiras páginas.
    await renderPageIntoShell(1, generation);
    if (pdfDocument.numPages >= 2) {
      renderPageIntoShell(2, generation);
    }

    pageIndicator.textContent = `Página 1 / ${pdfDocument.numPages}`;
    readerStatus.textContent = `Lendo: ${book.title}`;
    canvasStage.scrollTop = 0;
  } catch (error) {
    console.error("Erro ao carregar PDF:", error);
    pdfLoaded = false;
    readerStatus.textContent = "Erro ao carregar o livro";
    notify("Não foi possível abrir o PDF. Use o Live Server.");
  } finally {
    canvasReader.classList.remove("loading");
  }
}

function buildContinuousPages() {
  pdfPages.innerHTML = "";

  const fragment = document.createDocumentFragment();

  for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber++) {
    const shell = document.createElement("section");
    shell.className = "pdf-page-shell";
    shell.dataset.page = String(pageNumber);

    const placeholder = document.createElement("div");
    placeholder.className = "pdf-page-placeholder";

    shell.appendChild(placeholder);
    fragment.appendChild(shell);
  }

  pdfPages.appendChild(fragment);
}

function setupLazyPageRendering() {
  if (pageObserver) {
    pageObserver.disconnect();
  }

  pageObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;

        const pageNumber = Number(entry.target.dataset.page);
        renderPageIntoShell(pageNumber, renderGeneration);
      }
    },
    {
      root: canvasStage,
      // Pré-carrega páginas antes de chegarem à tela.
      rootMargin: "1200px 0px 1200px 0px",
      threshold: 0.01
    }
  );

  document.querySelectorAll(".pdf-page-shell").forEach(shell => {
    pageObserver.observe(shell);
  });
}

function setupCurrentPageTracking() {
  if (pagePositionObserver) {
    pagePositionObserver.disconnect();
  }

  pagePositionObserver = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter(entry => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio);

      if (!visible.length || !pdfDocument) return;

      currentPageNumber = Number(visible[0].target.dataset.page);
      pageIndicator.textContent =
        `Página ${currentPageNumber} / ${pdfDocument.numPages}`;
    },
    {
      root: canvasStage,
      threshold: [0.15, 0.3, 0.5, 0.7]
    }
  );

  document.querySelectorAll(".pdf-page-shell").forEach(shell => {
    pagePositionObserver.observe(shell);
  });
}

async function renderPageIntoShell(pageNumber, generation = renderGeneration) {
  if (!pdfDocument || generation !== renderGeneration) return;

  const shell = pdfPages.querySelector(
    `.pdf-page-shell[data-page="${pageNumber}"]`
  );

  if (!shell || shell.classList.contains("rendered") || shell.classList.contains("rendering")) {
    return;
  }

  shell.classList.add("rendering");

  try {
    const page = await pdfDocument.getPage(pageNumber);
    if (generation !== renderGeneration) return;

    const baseViewport = page.getViewport({ scale: 1 });
    const availableWidth = Math.max(
      320,
      Math.min(canvasStage.clientWidth - 60, 1050)
    );

    const fitScale = Math.min(2.15, availableWidth / baseViewport.width);
    const scale = fitScale * pdfZoom;
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.className = "pdf-page-canvas";
    canvas.setAttribute("aria-label", `Página ${pageNumber}`);

    const outputScale = Math.min(window.devicePixelRatio || 1, 1.75);
    const context = canvas.getContext("2d", { alpha: false });

    canvas.width = Math.floor(viewport.width * outputScale);
    canvas.height = Math.floor(viewport.height * outputScale);
    canvas.style.width = `${Math.floor(viewport.width)}px`;
    canvas.style.height = `${Math.floor(viewport.height)}px`;

    const transform =
      outputScale !== 1
        ? [outputScale, 0, 0, outputScale, 0, 0]
        : null;

    const task = page.render({
      canvasContext: context,
      transform,
      viewport
    });

    activeRenderTasks.set(pageNumber, task);
    await task.promise;
    activeRenderTasks.delete(pageNumber);

    if (generation !== renderGeneration) return;

    shell.appendChild(canvas);
    shell.style.minHeight = `${Math.floor(viewport.height)}px`;
    shell.style.width = `${Math.floor(viewport.width)}px`;
    shell.classList.remove("rendering");
    shell.classList.add("rendered");

    if (pageObserver) {
      pageObserver.unobserve(shell);
    }
  } catch (error) {
    activeRenderTasks.delete(pageNumber);
    shell?.classList.remove("rendering");

    if (error?.name !== "RenderingCancelledException") {
      console.error(`Erro ao renderizar página ${pageNumber}:`, error);
    }
  }
}


function updateZoomControls() {
  const percent = Math.round(pdfZoom * 100);
  zoomValueButton.textContent = `${percent}%`;

  zoomOutButton.disabled = pdfZoom <= MIN_ZOOM;
  zoomInButton.disabled = pdfZoom >= MAX_ZOOM;

  pdfPages.classList.toggle("zoomed", pdfZoom > 1);
}

async function setPdfZoom(nextZoom) {
  const clamped = Math.min(
    MAX_ZOOM,
    Math.max(MIN_ZOOM, Math.round(nextZoom * 100) / 100)
  );

  if (clamped === pdfZoom) {
    updateZoomControls();
    return;
  }

  // Guarda a página atual para manter a leitura no mesmo ponto.
  const pageBeforeZoom = currentPageNumber;

  pdfZoom = clamped;
  updateZoomControls();

  if (!pdfDocument || !pdfLoaded) {
    return;
  }

  // Cancela renderizações em andamento.
  activeRenderTasks.forEach(task => {
    try {
      task.cancel();
    } catch (_) {}
  });
  activeRenderTasks.clear();

  // Limpa apenas os canvases já renderizados.
  const shells = [...pdfPages.querySelectorAll(".pdf-page-shell")];

  shells.forEach(shell => {
    const canvas = shell.querySelector("canvas");
    if (canvas) canvas.remove();

    shell.classList.remove("rendered", "rendering");
    shell.style.minHeight = "";
    shell.style.width = "";
  });

  setupLazyPageRendering();

  // Renderiza primeiro a página atual e as vizinhas.
  const pagesToRender = [
    pageBeforeZoom - 1,
    pageBeforeZoom,
    pageBeforeZoom + 1
  ].filter(
    pageNumber =>
      pageNumber >= 1 && pageNumber <= pdfDocument.numPages
  );

  for (const pageNumber of pagesToRender) {
    await renderPageIntoShell(pageNumber, renderGeneration);
  }

  requestAnimationFrame(() => {
    const currentShell = pdfPages.querySelector(
      `.pdf-page-shell[data-page="${pageBeforeZoom}"]`
    );

    if (currentShell) {
      // Mantém a mesma página visível após alterar o zoom.
      canvasStage.scrollTop = Math.max(
        0,
        currentShell.offsetTop - 18
      );
    }

    // Em zoom acima de 100%, começa mostrando o centro da página.
    // O usuário ainda pode rolar horizontalmente para qualquer lado.
    const maxHorizontal =
      Math.max(0, canvasStage.scrollWidth - canvasStage.clientWidth);

    canvasStage.scrollLeft =
      pdfZoom > 1 ? Math.round(maxHorizontal / 2) : 0;
  });

  notify(`Zoom do PDF: ${Math.round(pdfZoom * 100)}%`);
}

async function reloadVisiblePages() {
  if (!pdfDocument) {
    await openPdf();
    return;
  }

  const shells = [...pdfPages.querySelectorAll(".pdf-page-shell")];
  const visibleShells = shells.filter(shell => {
    const rect = shell.getBoundingClientRect();
    const stageRect = canvasStage.getBoundingClientRect();
    return rect.bottom >= stageRect.top && rect.top <= stageRect.bottom;
  });

  for (const shell of visibleShells) {
    const pageNumber = Number(shell.dataset.page);
    const oldCanvas = shell.querySelector("canvas");
    if (oldCanvas) oldCanvas.remove();
    shell.classList.remove("rendered");
    await renderPageIntoShell(pageNumber);
  }
}

function clearCanvasReader(removeReadingState = true) {
  pdfLoaded = false;
  currentPageNumber = 1;
  currentPdfUrl = null;
  renderGeneration++;

  if (pageObserver) {
    pageObserver.disconnect();
    pageObserver = null;
  }

  if (pagePositionObserver) {
    pagePositionObserver.disconnect();
    pagePositionObserver = null;
  }

  activeRenderTasks.forEach(task => {
    try {
      task.cancel();
    } catch (_) {}
  });
  activeRenderTasks.clear();

  if (pdfDocument) {
    try {
      pdfDocument.destroy();
    } catch (_) {}
  }

  pdfDocument = null;
  pdfPages.innerHTML = "";
  pageIndicator.textContent = "Página 1 / 1";

  if (removeReadingState) {
    readerPanel.classList.remove("reading");
  }
}

function setFictionFolder(open) {
  fictionFolder.classList.toggle("open", open);
  fictionBooks.classList.toggle("open", open);
  fictionFolder.setAttribute("aria-expanded", String(open));
}

fictionFolder.addEventListener("click", () => {
  const willOpen = !fictionBooks.classList.contains("open");
  setFictionFolder(willOpen);
  notify(willOpen ? "Pasta Livros de Ficção aberta" : "Pasta Livros de Ficção fechada");
});

rows.forEach(row => {
  row.addEventListener("click", () => {
    selectBook(row.dataset.book, true);
  });
});

document.getElementById("readButton").addEventListener("click", openPdf);

zoomOutButton.addEventListener("click", () => {
  setPdfZoom(pdfZoom - ZOOM_STEP);
});

zoomInButton.addEventListener("click", () => {
  setPdfZoom(pdfZoom + ZOOM_STEP);
});

zoomValueButton.addEventListener("click", () => {
  setPdfZoom(1);
});

document.getElementById("reloadPdf").addEventListener("click", async () => {
  await reloadVisiblePages();
  notify("Páginas visíveis recarregadas");
});

document.getElementById("fullscreenReader").addEventListener("click", () => {
  readerPanel.classList.toggle("fullscreen-reader");
  notify(
    readerPanel.classList.contains("fullscreen-reader")
      ? "Leitor expandido"
      : "Leitor restaurado"
  );
});

document.getElementById("homeButton").addEventListener("click", () => {
  applyTheme("theme-home");
  pageTitle.textContent = "BIBLIOTECA DIGITAL";
  pageSubtitle.textContent = "Escolha um livro no painel lateral para começar a leitura.";
  themeBadge.textContent = "ACERVO LOCAL";
  readerPanel.classList.remove("reading");
  clearCanvasReader();
  pdfLoaded = false;
  syncEditorToCurrentTheme();
  notify("Centro da Biblioteca");
});

modules.forEach(module => {
  module.addEventListener("click", () => {
    modules.forEach(item => item.classList.remove("active"));
    module.classList.add("active");
    notify(`Módulo ${module.textContent.trim()} selecionado`);
  });
});

search.addEventListener("input", () => {
  const value = search.value.trim().toLowerCase();

  let hasVisibleBook = false;

  rows.forEach(row => {
    const text = row.textContent.toLowerCase();
    const visible = text.includes(value);
    row.style.display = visible ? "flex" : "none";
    if (visible) hasVisibleBook = true;
  });

  if (value) {
    setFictionFolder(hasVisibleBook);
  } else {
    rows.forEach(row => row.style.display = "flex");
  }
});

document.querySelectorAll(".menu-item").forEach(item => {
  item.addEventListener("click", () => {
    notify(`${item.textContent} selecionado`);
  });
});



// Atualização adicional do indicador durante a rolagem contínua.
let scrollPageTimer = null;

canvasStage.addEventListener("scroll", () => {
  if (!pdfDocument) return;

  clearTimeout(scrollPageTimer);
  scrollPageTimer = setTimeout(() => {
    const stageRect = canvasStage.getBoundingClientRect();
    const targetY = stageRect.top + Math.min(stageRect.height * 0.35, 260);

    let nearestPage = currentPageNumber;
    let nearestDistance = Infinity;

    pdfPages.querySelectorAll(".pdf-page-shell").forEach(shell => {
      const rect = shell.getBoundingClientRect();
      const distance = Math.abs(rect.top - targetY);

      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestPage = Number(shell.dataset.page);
      }
    });

    currentPageNumber = nearestPage;
    pageIndicator.textContent =
      `Página ${currentPageNumber} / ${pdfDocument.numPages}`;
  }, 35);
}, { passive: true });


// ======================================================
// PROTEÇÕES DE INTERFACE DO LEITOR
// ======================================================

// Bloqueia o menu de contexto em toda a aplicação, inclusive no canvas.
document.addEventListener(
  "contextmenu",
  (event) => {
    event.preventDefault();
    notify("Clique com o botão direito está desativado.");
  },
  true
);

// Impede arrastar o conteúdo para fora da página.
document.addEventListener(
  "dragstart",
  (event) => {
    event.preventDefault();
  },
  true
);

// Bloqueia atalhos comuns de salvar, imprimir e abrir código/ferramentas.
// Isso é uma proteção de interface; não substitui controle de acesso no servidor.
document.addEventListener(
  "keydown",
  (event) => {
    const key = event.key.toLowerCase();

    const blocked =
      (event.ctrlKey && key === "s") ||
      (event.ctrlKey && key === "p") ||
      (event.ctrlKey && key === "u") ||
      (event.ctrlKey && event.shiftKey && ["i", "j", "c"].includes(key)) ||
      event.key === "F12";

    if (blocked) {
      event.preventDefault();
      event.stopPropagation();
      notify("Esta ação está desativada.");
    }
  },
  true
);

// Redimensionamento: redesenha a página para continuar ajustada ao leitor.
let resizeTimer;
window.addEventListener("resize", () => {
  if (!pdfLoaded || !pdfDocument) return;

  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const currentScrollRatio =
      canvasStage.scrollHeight > canvasStage.clientHeight
        ? canvasStage.scrollTop / (canvasStage.scrollHeight - canvasStage.clientHeight)
        : 0;

    const bookKey = currentBookKey;
    openPdf().then(() => {
      if (bookKey === currentBookKey) {
        requestAnimationFrame(() => {
          const maxScroll = canvasStage.scrollHeight - canvasStage.clientHeight;
          canvasStage.scrollTop = Math.max(0, maxScroll * currentScrollRatio);
        });
      }
    });
  }, 260);
});


// ======================================================
// EDITOR DE CORES — CORRIGIDO
// ======================================================
const colorInputs = {
  color1: document.getElementById("color1"),
  color2: document.getElementById("color2"),
  color3: document.getElementById("color3"),
  color4: document.getElementById("color4")
};

const saveColorsButton = document.getElementById("saveColors");
const resetColorsButton = document.getElementById("resetColors");

const themeDefaultColors = {
  "theme-home": {
    color1: "#1267ea",
    color2: "#0758ce",
    color3: "#eef3f9",
    color4: "#ffffff"
  },
  "theme-duna": {
    color1: "#cf7f28",
    color2: "#8b4b17",
    color3: "#d7a15d",
    color4: "#fff6e4"
  },
  "theme-got": {
    color1: "#2d6c91",
    color2: "#173f59",
    color3: "#c9d8e0",
    color4: "#f9fcfe"
  },
  "theme-androides": {
    color1: "#00d5d8",
    color2: "#7354ff",
    color3: "#07131c",
    color4: "#0b1923"
  }
};

function getCurrentThemeClass() {
  return ["theme-home", "theme-duna", "theme-got", "theme-androides"]
    .find(theme => body.classList.contains(theme)) || "theme-home";
}

function setEditorValues(colors) {
  Object.entries(colorInputs).forEach(([key, input]) => {
    if (input && colors[key]) {
      input.value = colors[key];
    }
  });
}

function getEditorValues() {
  return {
    color1: colorInputs.color1.value,
    color2: colorInputs.color2.value,
    color3: colorInputs.color3.value,
    color4: colorInputs.color4.value
  };
}

function applyColorsToPage(colors) {
  body.classList.add("custom-colors");
  body.style.setProperty("--user-color-1", colors.color1);
  body.style.setProperty("--user-color-2", colors.color2);
  body.style.setProperty("--user-color-3", colors.color3);
  body.style.setProperty("--user-color-4", colors.color4);
}

function previewCurrentColors() {
  applyColorsToPage(getEditorValues());
}

function saveCurrentColors() {
  const colors = getEditorValues();
  applyColorsToPage(colors);

  localStorage.setItem(
    "biblioteca-custom-colors",
    JSON.stringify(colors)
  );

  saveColorsButton.classList.add("saved");
  saveColorsButton.textContent = "Salvo ✓";

  setTimeout(() => {
    saveColorsButton.classList.remove("saved");
    saveColorsButton.textContent = "Salvar";
  }, 1200);

  notify("Cores salvas e aplicadas ao site");
}

function resetCustomColors() {
  body.classList.remove("custom-colors");

  body.style.removeProperty("--user-color-1");
  body.style.removeProperty("--user-color-2");
  body.style.removeProperty("--user-color-3");
  body.style.removeProperty("--user-color-4");

  localStorage.removeItem("biblioteca-custom-colors");

  const defaults = themeDefaultColors[getCurrentThemeClass()];
  setEditorValues(defaults);

  notify("Cores originais do tema restauradas");
}

function syncEditorToCurrentTheme() {
  if (body.classList.contains("custom-colors")) {
    return;
  }

  const defaults = themeDefaultColors[getCurrentThemeClass()];
  if (defaults) {
    setEditorValues(defaults);
  }
}

function restoreSavedColors() {
  const saved = localStorage.getItem("biblioteca-custom-colors");

  if (!saved) {
    syncEditorToCurrentTheme();
    return;
  }

  try {
    const colors = JSON.parse(saved);

    if (
      colors.color1 &&
      colors.color2 &&
      colors.color3 &&
      colors.color4
    ) {
      setEditorValues(colors);
      applyColorsToPage(colors);
    } else {
      localStorage.removeItem("biblioteca-custom-colors");
    }
  } catch (error) {
    localStorage.removeItem("biblioteca-custom-colors");
  }
}

/* Pré-visualização imediata:
   ao mexer em qualquer seletor, a página muda na hora.
   O botão Salvar grava a escolha para continuar após atualizar a página. */
Object.values(colorInputs).forEach(input => {
  input.addEventListener("input", previewCurrentColors);
  input.addEventListener("change", previewCurrentColors);
});

saveColorsButton.addEventListener("click", saveCurrentColors);
resetColorsButton.addEventListener("click", resetCustomColors);

updateZoomControls();

// Estado inicial
selectBook("duna", false);
setFictionFolder(false);
restoreSavedColors();
