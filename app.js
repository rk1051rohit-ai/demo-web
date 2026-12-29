(() => {
  const FRAME_COUNT = 48;
  const SCROLL_DISTANCE = 3200; // px of scroll travel across the 48 frames
  const framePath = (index) =>
    `./frames/ezgif-frame-${String(index + 1).padStart(3, "0")}.jpg`;

  const canvas = document.getElementById("sequence-canvas");
  const ctx = canvas.getContext("2d", { alpha: false });
  const preloader = document.getElementById("preloader");
  const preloaderFill = document.getElementById("preloader-fill");
  const preloaderCount = document.getElementById("preloader-count");
  const frameCounter = document.getElementById("frame-counter");
  const progressBar = document.getElementById("progress-bar");
  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const heroBeats = [
    { el: document.getElementById("hero-copy"), range: [0.0, 0.0, 0.06, 0.30], centered: false },
    { el: document.getElementById("hero-copy-2"), range: [0.30, 0.38, 0.52, 0.60], centered: false },
    { el: document.getElementById("hero-copy-3"), range: [0.60, 0.69, 0.91, 1.0], centered: true },
  ];

  let lenis = null;

  const images = new Array(FRAME_COUNT);
  const state = { frame: 0 };
  let lastRenderedIndex = -1;
  let lastViewportWidth = 0;
  let lastViewportHeight = 0;
  let rafId = null;
  let pendingFrame = 0;

  function resizeCanvas(force = false) {
    const width = window.innerWidth;
    const height = window.innerHeight;
    // Ignore tiny height jitter caused by iOS/Android URL bar collapsing during scroll
    const widthChanged = width !== lastViewportWidth;
    const heightJumped = Math.abs(height - lastViewportHeight) > 120;
    if (!force && !widthChanged && !heightJumped && lastViewportWidth > 0) {
      return false;
    }

    lastViewportWidth = width;
    lastViewportHeight = height;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    renderFrame(Math.round(state.frame), true);
    return true;
  }

  function scheduleRender(index) {
    pendingFrame = index;
    if (rafId !== null) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      renderFrame(pendingFrame);
    });
  }

  function renderFrame(index, force = false) {
    const clamped = Math.max(0, Math.min(FRAME_COUNT - 1, index));
    if (!force && clamped === lastRenderedIndex) return;

    const img = images[clamped] || findNearestLoaded(clamped);
    if (!img || !img.complete || img.naturalWidth === 0) return;

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;

    // Cover scaling, anchored slightly right on narrow screens to keep the wok & chef centered
    const scale = Math.max(vw / iw, vh / ih);
    const drawW = iw * scale;
    const drawH = ih * scale;
    const xFocus = vw < 860 ? 0.58 : 0.5;
    const yFocus = 0.5;
    const offsetX = (vw - drawW) * xFocus;
    const offsetY = (vh - drawH) * yFocus;

    ctx.fillStyle = "#0c0403";
    ctx.fillRect(0, 0, vw, vh);
    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);

    lastRenderedIndex = clamped;
    frameCounter.textContent = `${String(clamped + 1).padStart(2, "0")} / ${FRAME_COUNT}`;
  }

  function findNearestLoaded(target) {
    for (let offset = 1; offset < FRAME_COUNT; offset++) {
      const before = target - offset;
      const after = target + offset;
      if (before >= 0 && images[before]?.complete && images[before].naturalWidth) {
        return images[before];
      }
      if (after < FRAME_COUNT && images[after]?.complete && images[after].naturalWidth) {
        return images[after];
      }
    }
    return null;
  }

  function clamp01(v) {
    return Math.max(0, Math.min(1, v));
  }

  function smoothstep(edge0, edge1, x) {
    if (edge0 === edge1) return x >= edge1 ? 1 : 0;
    const t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
  }

  function updateUI(progress) {
    progressBar.style.transform = `scaleX(${clamp01(progress)})`;

    const mobile = window.innerWidth <= 860;
    heroBeats.forEach(({ el, range: [inStart, peakStart, peakEnd, outEnd], centered }) => {
      if (!el) return;
      let opacity = 1;

      if (progress < peakStart) {
        opacity = smoothstep(inStart, peakStart, progress);
      } else if (progress > peakEnd) {
        opacity = 1 - smoothstep(peakEnd, outEnd, progress);
      } else if (progress < inStart || progress > outEnd) {
        opacity = 0;
      }

      const drift = (1 - opacity) * (progress > peakEnd ? -20 : 22);
      const scale = 0.96 + opacity * 0.04;
      const useBlur = !prefersReducedMotion && !mobile;
      const blur = useBlur ? (1 - opacity) * 8 : 0;
      el.style.opacity = opacity.toFixed(3);
      el.style.filter = blur > 0.15 ? `blur(${blur.toFixed(1)}px)` : "none";
      if (centered) {
        el.style.transform = `translate3d(-50%, calc(-50% + ${drift.toFixed(1)}px), 0) scale(${scale.toFixed(3)})`;
      } else {
        el.style.transform = mobile
          ? `translate3d(0, ${drift.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`
          : `translate3d(0, calc(-50% + ${drift.toFixed(1)}px), 0) scale(${scale.toFixed(3)})`;
      }
      el.style.visibility = opacity <= 0.001 ? "hidden" : "visible";
    });
  }

  function loadImage(index) {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.src = framePath(index);
      const finish = () => {
        images[index] = img;
        resolve(img);
      };
      img.onload = () => {
        if (img.decode) {
          img.decode().then(finish, finish);
        } else {
          finish();
        }
      };
      img.onerror = finish;
    });
  }

  async function preloadFrames() {
    let loaded = 0;
    const track = preloader.querySelector(".preloader-track");

    const tickProgress = () => {
      loaded += 1;
      const pct = Math.round((loaded / FRAME_COUNT) * 100);
      preloaderFill.style.width = `${pct}%`;
      preloaderCount.textContent = `${loaded} / ${FRAME_COUNT}`;
      if (track) track.setAttribute("aria-valuenow", String(pct));
    };

    // Load the opening frame first so the stage is immediately ready
    await loadImage(0);
    tickProgress();
    renderFrame(0, true);

    // Load remaining frames with bounded concurrency so mobile devices stay responsive
    const CONCURRENCY = window.innerWidth < 768 ? 4 : 6;
    let nextIndex = 1;

    async function worker() {
      while (nextIndex < FRAME_COUNT) {
        const idx = nextIndex++;
        await loadImage(idx);
        tickProgress();
      }
    }

    const workers = [];
    for (let i = 0; i < CONCURRENCY; i++) {
      workers.push(worker());
    }
    await Promise.all(workers);

    preloader.classList.add("is-done");
  }

  function initSmoothScroll() {
    if (prefersReducedMotion || !window.Lenis) return;

    lenis = new Lenis({
      duration: 1.25,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 0.9,
      touchMultiplier: 1.4,
      infinite: false,
    });

    lenis.on("scroll", () => {
      if (window.ScrollTrigger) ScrollTrigger.update();
      updateHeaderState();
    });

    if (window.gsap) {
      gsap.ticker.add((time) => lenis.raf(time * 1000));
      gsap.ticker.lagSmoothing(0);
    } else {
      const raf = (time) => {
        lenis.raf(time);
        requestAnimationFrame(raf);
      };
      requestAnimationFrame(raf);
    }
  }

  function scrollToTarget(target) {
    if (lenis) {
      lenis.scrollTo(target, { offset: target === 0 ? 0 : -76, duration: 1.2 });
    } else if (target === 0) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      const el = typeof target === "string" ? document.querySelector(target) : target;
      if (el) el.scrollIntoView({ behavior: "smooth" });
    }
  }

  function setupScrollAnimation() {
    if (window.gsap && window.ScrollTrigger) {
      gsap.registerPlugin(ScrollTrigger);

      const scrubAmount = prefersReducedMotion ? true : 0.6;
      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: "#sequence-section",
          start: "top top",
          end: `+=${SCROLL_DISTANCE}`,
          pin: true,
          scrub: scrubAmount,
          anticipatePin: 1,
          onUpdate: (self) => {
            updateUI(self.progress);
          },
        },
      });

      tl.to(state, {
        frame: FRAME_COUNT - 1,
        ease: "none",
        onUpdate: () => {
          scheduleRender(Math.round(state.frame));
        },
      });

      updateUI(0);
      ScrollTrigger.refresh();
    } else {
      // Offline fallback if CDN scripts cannot load
      const section = document.getElementById("sequence-section");
      const stage = section.querySelector(".canvas-stage");
      section.style.height = `calc(100svh + ${SCROLL_DISTANCE}px)`;
      stage.style.position = "sticky";
      stage.style.top = "0";

      const onScroll = () => {
        const progress = clamp01(window.scrollY / SCROLL_DISTANCE);
        state.frame = progress * (FRAME_COUNT - 1);
        scheduleRender(Math.round(state.frame));
        updateUI(progress);
      };

      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();
    }
  }

  function bindReplayButtons() {
    const btn = document.getElementById("replay-btn");
    if (btn) btn.addEventListener("click", () => scrollToTarget(0));

    document.querySelectorAll('a[href^="#"]').forEach((link) => {
      link.addEventListener("click", (e) => {
        const href = link.getAttribute("href");
        if (!href || href === "#") return;
        if (href === "#top") {
          e.preventDefault();
          scrollToTarget(0);
          return;
        }
        const targetEl = document.querySelector(href);
        if (targetEl) {
          e.preventDefault();
          scrollToTarget(href);
        }
      });
    });
  }

  function bindDemoSections() {
    const tablist = document.querySelector('#menu [role="tablist"]');
    const indicator = document.getElementById("menu-tab-indicator");
    const stage = document.getElementById("menu-panels-stage");
    const tabs = Array.from(document.querySelectorAll(".menu-tab"));
    const panels = Array.from(document.querySelectorAll(".menu-panel"));

    let activeIndex = Math.max(0, tabs.findIndex((t) => t.getAttribute("aria-selected") === "true"));
    let transitionToken = 0;

    function positionIndicator(tab, instant = false) {
      if (!indicator || !tab) return;
      if (instant) indicator.classList.add("is-instant");
      indicator.style.width = `${tab.offsetWidth}px`;
      indicator.style.transform = `translate3d(${tab.offsetLeft}px, 0, 0)`;
      if (instant) {
        void indicator.offsetWidth;
        indicator.classList.remove("is-instant");
      }
      if (tablist && tablist.scrollWidth > tablist.clientWidth) {
        const left = tab.offsetLeft - (tablist.clientWidth - tab.offsetWidth) / 2;
        tablist.scrollTo({ left: Math.max(0, left), behavior: instant ? "auto" : "smooth" });
      }
    }

    function activateTab(newIndex, focusTab = false) {
      if (newIndex < 0 || newIndex >= tabs.length) return;
      const targetTab = tabs[newIndex];
      if (focusTab) targetTab.focus();
      if (newIndex === activeIndex) return;

      const prevIndex = activeIndex;
      const direction = newIndex > prevIndex ? 1 : -1;
      const outgoing = panels[prevIndex];
      const incoming = panels[newIndex];
      const myToken = ++transitionToken;

      activeIndex = newIndex;

      tabs.forEach((t, idx) => {
        const isSelected = idx === newIndex;
        t.setAttribute("aria-selected", String(isSelected));
        t.setAttribute("tabindex", isSelected ? "0" : "-1");
        t.classList.toggle("is-active", isSelected);
      });

      positionIndicator(targetTab);

      if (prefersReducedMotion || !stage || !outgoing || !incoming) {
        panels.forEach((p, idx) => {
          p.classList.remove("is-entering", "is-leaving");
          if (idx === newIndex) {
            p.removeAttribute("hidden");
            p.classList.add("is-active");
          } else {
            p.classList.remove("is-active");
            p.setAttribute("hidden", "");
          }
        });
        if (stage) stage.style.height = "";
        return;
      }

      // Clean up any in-flight panel states first
      panels.forEach((p) => {
        if (p !== outgoing && p !== incoming) {
          p.classList.remove("is-active", "is-entering", "is-leaving");
          p.setAttribute("hidden", "");
        }
      });

      const fromHeight = stage.offsetHeight || outgoing.offsetHeight;
      stage.style.height = `${fromHeight}px`;

      incoming.removeAttribute("hidden");
      incoming.classList.remove("is-leaving", "is-active");
      incoming.style.setProperty("--slide-from", `${direction * 34}px`);
      incoming.classList.add("is-entering");

      outgoing.classList.remove("is-entering", "is-active");
      outgoing.style.setProperty("--slide-to", `${direction * -34}px`);
      outgoing.classList.add("is-leaving");

      const toHeight = incoming.offsetHeight;
      void incoming.offsetWidth;

      requestAnimationFrame(() => {
        if (myToken !== transitionToken) return;
        stage.style.height = `${toHeight}px`;
        incoming.classList.remove("is-entering");
        incoming.classList.add("is-active");
      });

      window.setTimeout(() => {
        if (myToken !== transitionToken) return;
        outgoing.classList.remove("is-leaving");
        outgoing.setAttribute("hidden", "");
        stage.style.height = "";
        if (window.ScrollTrigger) ScrollTrigger.refresh();
      }, 560);
    }

    tabs.forEach((tab, idx) => {
      tab.addEventListener("click", () => activateTab(idx));
      tab.addEventListener("keydown", (e) => {
        if (e.key === "ArrowRight") {
          e.preventDefault();
          activateTab((idx + 1) % tabs.length, true);
        } else if (e.key === "ArrowLeft") {
          e.preventDefault();
          activateTab((idx - 1 + tabs.length) % tabs.length, true);
        } else if (e.key === "Home") {
          e.preventDefault();
          activateTab(0, true);
        } else if (e.key === "End") {
          e.preventDefault();
          activateTab(tabs.length - 1, true);
        }
      });
    });

    positionIndicator(tabs[activeIndex], true);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => positionIndicator(tabs[activeIndex], true));
    }
    if (window.ResizeObserver && tablist) {
      const ro = new ResizeObserver(() => positionIndicator(tabs[activeIndex], true));
      ro.observe(tablist);
    } else {
      window.addEventListener("resize", () => positionIndicator(tabs[activeIndex], true), { passive: true });
    }

    const form = document.getElementById("reservation-form");
    const confirmation = document.getElementById("res-confirmation");
    if (form && confirmation) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        confirmation.removeAttribute("hidden");
      });
    }
  }

  const siteHeader = document.querySelector(".site-header");

  function updateHeaderState() {
    if (!siteHeader) return;
    siteHeader.classList.toggle("is-scrolled", window.scrollY > SCROLL_DISTANCE - 40);
  }

  let resizeTimer = null;
  window.addEventListener("scroll", updateHeaderState, { passive: true });
  updateHeaderState();

  window.addEventListener(
    "resize",
    () => {
      const changed = resizeCanvas(false);
      if (changed) {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          if (window.ScrollTrigger) ScrollTrigger.refresh();
        }, 180);
      }
    },
    { passive: true }
  );

  window.addEventListener("orientationchange", () => {
    setTimeout(() => {
      resizeCanvas(true);
      if (window.ScrollTrigger) ScrollTrigger.refresh();
    }, 200);
  });

  resizeCanvas(true);
  initSmoothScroll();
  bindReplayButtons();
  bindDemoSections();
  setupScrollAnimation();
  preloadFrames();
})();
