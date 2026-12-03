import { required } from './dom';
import { LOADING_QUOTES } from './loading-quotes';

export function createLoadingScreen() {
  const loading = required<HTMLElement>('loading');
  const loadingStage = required<HTMLElement>('loading-stage');
  const loadingValue = required<HTMLElement>('loading-value');
  const loadingBar = required<HTMLElement>('loading-bar');
  const loadingKind = required<HTMLElement>('loading-kind');
  const loadingQuoteText = required<HTMLElement>('loading-quote-text');
  const loadingQuoteSource = required<HTMLElement>('loading-quote-source');
  const loadingFoot = required<HTMLElement>('loading-foot');
  const loadingError = required<HTMLElement>('loading-error');
  const loadingErrorMessage = required<HTMLElement>('loading-error-message');
  const loadingRetry = required<HTMLButtonElement>('loading-retry');
  const loadingReturn = required<HTMLButtonElement>('loading-return');
  const mapModes = required<HTMLFieldSetElement>('map-modes');
  const unsupported = required<HTMLElement>('unsupported');
  let loaderHideTimer: number | undefined;
  function setLoadingStage(stage: string, progress?: number): void {
    loadingStage.textContent = stage;
    if (progress !== undefined) {
      const percentage = Math.max(0, Math.min(100, Math.round(progress * 100)));
      loadingValue.textContent = `${percentage}%`;
      loadingBar.style.width = `${percentage}%`;
    }
  }

  function cancelLoaderHide(): void {
    if (loaderHideTimer === undefined) return;
    window.clearTimeout(loaderHideTimer);
    loaderHideTimer = undefined;
  }

  function showLoader(): void {
    cancelLoaderHide();
    unsupported.hidden = true;
    loading.classList.remove('is-done');
    loadingError.hidden = true;
    loadingFoot.hidden = false;
    loading.hidden = false;
    mapModes.hidden = true;
  }

  function hideLoader(): void {
    cancelLoaderHide();
    loading.classList.add('is-done');
    loaderHideTimer = window.setTimeout(() => {
      loaderHideTimer = undefined;
      loading.hidden = true;
    }, 500);
  }

  function showLaunchError(message: string): void {
    cancelLoaderHide();
    loading.classList.remove('is-done');
    loading.hidden = false;
    loadingFoot.hidden = true;
    loadingErrorMessage.textContent = message || 'The operation could not be reached.';
    loadingError.hidden = false;
  }
  function startLoadingQuotes(): () => void {
    const order = LOADING_QUOTES.map((_, i) => i);
    for (let i = order.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    let index = 0;
    const show = () => {
      const quote = LOADING_QUOTES[order[index % order.length]];
      loadingKind.textContent = quote.kind;
      loadingQuoteText.textContent = quote.text;
      loadingQuoteSource.textContent = quote.source;
      index += 1;
    };
    show();
    const timer = window.setInterval(show, 6000);
    return () => window.clearInterval(timer);
  }

  return {
    setLoadingStage, showLoader, hideLoader, showLaunchError, startLoadingQuotes,
    retry: loadingRetry,
    back: loadingReturn,
    showUnsupported() { unsupported.hidden = false; hideLoader(); },
  };
}

export type LoadingScreen = ReturnType<typeof createLoadingScreen>;
