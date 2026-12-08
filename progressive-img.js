import templateContent from './template.html';

const template = document.createElement('template');

template.innerHTML = templateContent;

const setOrRemoveAttribute = (element, attribute, value) => {
  if (element.getAttribute(attribute) === value) {
    return;
  }

  if (typeof value === 'string') {
    element.setAttribute(attribute, value);
  } else {
    element.removeAttribute(attribute);
  }
};

class ProgressiveImg extends HTMLElement {
  #container;

  #placeholderImage;

  #finalImage;

  #observer;

  #placeholderObserver;

  #initialized = false;

  static get is() {
    return 'progressive-img';
  }

  static get observedAttributes() {
    return [
      'placeholder',
      'src',
      'srcset',
      'sizes',
      'alt',
      'load-strategy',
      'placeholder-load-strategy',
      'placeholder-fetchpriority',
      'final-fetchpriority',
      'intersection-margin',
      'placeholder-intersection-margin',
    ];
  }

  findImage(slotName) {
    const slot = this.shadowRoot.querySelector(`slot[name="${slotName}"]`);
    return slot.assignedElements()[0] ?? slot.firstElementChild;
  }

  findImages() {
    this.#placeholderImage = this.findImage('placeholder');
    this.#finalImage = this.findImage('final');
  }

  onLoad(event) {
    if (event.target === this.#finalImage) {
      this.finalLoaded();
    }
  }

  onImageError(event) {
    if (event.target === this.#placeholderImage) {
      this.onPlaceholderError();
    } else if (event.target === this.#finalImage) {
      this.onError();
    }
  }

  onSlotChange() {
    this.findImages();
    if (this.#initialized) {
      this.reset();
    }
  }

  markFinishedImages() {
    if (this.#finalImage.complete && this.#finalImage.naturalWidth > 0) {
      this.finalLoaded();
    }

    const placeholderFailed = this.#placeholderImage.complete
      && this.#placeholderImage.hasAttribute('src')
      && this.#placeholderImage.naturalWidth === 0;
    if (placeholderFailed) {
      this.onPlaceholderError();
    }
  }

  // The element's attribute wins, then a fetchpriority already on the image
  // (e.g. server-rendered), then the default.
  applyFetchPriority(image, attribute, defaultValue) {
    const value = this.getAttribute(attribute);
    if (value) {
      image.setAttribute('fetchpriority', value);
    } else if (!image.hasAttribute('fetchpriority')) {
      image.setAttribute('fetchpriority', defaultValue);
    }
  }

  finalLoaded() {
    this.#container.setAttribute('loaded', true);
  }

  onPlaceholderError() {
    this.#placeholderImage.setAttribute('failed', true);
    this.dispatchEvent(new CustomEvent('placeholderError', {
      detail: {
        src: this.getAttribute('placeholder'),
      },
    }));
  }

  onError() {
    this.dispatchEvent(new CustomEvent('error', {
      detail: {
        src: this.getAttribute('src'),
        srcset: this.getAttribute('srcset'),
      },
    }));
  }

  loadLarge() {
    setOrRemoveAttribute(this.#finalImage, 'src', this.getAttribute('src'));
    setOrRemoveAttribute(this.#finalImage, 'srcset', this.getAttribute('srcset'));
  }

  loadPlaceholder() {
    setOrRemoveAttribute(this.#placeholderImage, 'src', this.getAttribute('placeholder'));
  }

  static observeElementVisibility(previousObserver, element, rootMargin, onVisible) {
    if (previousObserver) {
      previousObserver.disconnect();
    }

    const observer = new IntersectionObserver((nodes) => {
      if (nodes[0].isIntersecting) {
        onVisible();
        observer.disconnect();
      }
    }, {
      rootMargin,
    });
    observer.observe(element);
    return observer;
  }

  observeVisibility() {
    this.#observer = ProgressiveImg.observeElementVisibility(
      this.#observer,
      this.#placeholderImage,
      this.getAttribute('intersection-margin') || '400px',
      this.loadLarge.bind(this),
    );
  }

  observePlaceholderVisibility() {
    this.#placeholderObserver = ProgressiveImg.observeElementVisibility(
      this.#placeholderObserver,
      this.#placeholderImage,
      this.getAttribute('placeholder-intersection-margin') || '800px',
      this.loadPlaceholder.bind(this),
    );
  }

  loadImages() {
    const placeholderLoadStrategy = this.getAttribute('placeholder-load-strategy') || 'on-visible';
    if (placeholderLoadStrategy === 'instant') {
      this.loadPlaceholder();
    } else if (placeholderLoadStrategy === 'on-visible') {
      this.observePlaceholderVisibility();
    }

    const loadStrategy = this.getAttribute('load-strategy') || 'on-visible';
    if (loadStrategy === 'instant') {
      this.loadLarge();
    } else if (loadStrategy === 'on-visible') {
      this.observeVisibility();
    }
  }

  reset() {
    const alt = this.getAttribute('alt');
    setOrRemoveAttribute(this.#placeholderImage, 'alt', alt);
    setOrRemoveAttribute(this.#finalImage, 'alt', alt);

    setOrRemoveAttribute(this.#finalImage, 'sizes', this.getAttribute('sizes'));

    this.applyFetchPriority(this.#placeholderImage, 'placeholder-fetchpriority', 'high');
    this.applyFetchPriority(this.#finalImage, 'final-fetchpriority', 'low');

    this.#placeholderImage.removeAttribute('failed');
    this.#container.removeAttribute('loaded');

    this.loadImages();
    this.markFinishedImages();
  }

  constructor() {
    super();

    this.attachShadow({ mode: 'open' });
    this.shadowRoot.appendChild(template.content.cloneNode(true));

    this.#container = this.shadowRoot.querySelector('.container');
    this.#container.addEventListener('click', this.loadLarge.bind(this));
    this.#container.addEventListener('load', this.onLoad.bind(this), true);
    this.#container.addEventListener('error', this.onImageError.bind(this), true);
    this.#container.addEventListener('slotchange', this.onSlotChange.bind(this));
  }

  connectedCallback() {
    this.findImages();
    this.#initialized = true;
    this.reset();
  }

  disconnectedCallback() {
    this.#initialized = false;
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (oldValue !== newValue && this.#initialized) {
      this.reset();
    }
  }
}

window.customElements.define(ProgressiveImg.is, ProgressiveImg);
