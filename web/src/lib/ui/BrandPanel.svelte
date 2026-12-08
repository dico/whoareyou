<!--
  The logo's colours with the name, a collage and one line (`pitch`): the left half of the
  sign-in screen, and a band on top of it on a phone. The collage is decoration only: pictures
  drawn in CSS and contact cards without text, so nothing about the household or what the app
  keeps shows before signing in. Breakpoints match SignInFrame's (880px split, 480px phone).
  Design: _design/login/b-delt.html.
-->
<script lang="ts">
  import Avatar from './Avatar.svelte';

  let { pitch }: { pitch: string } = $props();
</script>

<div class="panel">
  <p class="mark">
    <svg viewBox="0 0 512 512" aria-hidden="true">
      <circle cx="256" cy="256" r="240" fill="currentColor" fill-opacity="0.18" />
      <circle cx="256" cy="195" r="46" fill="currentColor" />
      <path
        d="M176 320c0-48 30-68 80-68s80 20 80 68v20c0 12-8 20-20 20H196c-12 0-20-8-20-20Z"
        fill="currentColor"
      />
      <circle cx="160" cy="185" r="34" fill="currentColor" fill-opacity="0.6" />
      <path
        d="M100 290c0-35 22-50 60-50s60 15 60 50v15c0 9-6 15-15 15h-90c-9 0-15-6-15-15Z"
        fill="currentColor"
        fill-opacity="0.6"
      />
      <circle cx="352" cy="185" r="34" fill="currentColor" fill-opacity="0.6" />
      <path
        d="M292 290c0-35 22-50 60-50s60 15 60 50v15c0 9-6 15-15 15h-90c-9 0-15-6-15-15Z"
        fill="currentColor"
        fill-opacity="0.6"
      />
    </svg>
    WhoareYou
  </p>

  <div class="collage" aria-hidden="true">
    <span class="tile t1"><span class="art sea"></span><span class="line"></span></span>
    <span class="tile t2"><span class="art sunset"></span><span class="line short"></span></span>
    <span class="tile t3"><span class="art forest"></span><span class="line"></span></span>
    <span class="chip c1">
      <Avatar name="M L" />
      <span class="lines"><span class="line"></span><span class="line short"></span></span>
    </span>
    <span class="chip c2">
      <Avatar name="T B" />
      <span class="lines"><span class="line"></span><span class="line short"></span></span>
    </span>
  </div>

  <p class="pitch">{pitch}</p>
</div>

<style>
  .panel {
    display: grid;
    grid-template-rows: auto 1fr auto;
    gap: var(--s8);
    overflow: hidden;
    padding: var(--s10) var(--s12);
    background: linear-gradient(var(--brand-dim), var(--brand-dim)), var(--brand);
    color: var(--on-brand);
  }

  .mark {
    display: flex;
    align-items: center;
    gap: var(--s3);
    font-size: var(--t-lg);
    font-weight: 700;
  }

  .mark svg {
    width: 34px;
    height: 34px;
  }

  .collage {
    position: relative;
    min-height: 320px;
  }

  .tile,
  .chip {
    position: absolute;
    background: var(--surface);
    box-shadow: var(--shadow-lg);
  }

  .tile {
    display: grid;
    gap: var(--s2);
    padding: var(--s2) var(--s2) var(--s3);
    border-radius: var(--radius-xl);
  }

  .art {
    display: block;
    aspect-ratio: 4 / 3;
    border-radius: var(--radius-md);
  }

  .sea {
    background: var(--art-sea);
  }

  .sunset {
    background: var(--art-sunset);
  }

  .forest {
    background: var(--art-forest);
  }

  .line {
    display: block;
    width: 60%;
    height: 8px;
    margin-left: var(--s1);
    border-radius: var(--radius-full);
    background: var(--border);
  }

  .short {
    width: 38%;
  }

  .chip {
    display: flex;
    align-items: center;
    gap: var(--s3);
    padding: var(--s2) var(--s5) var(--s2) var(--s2);
    border-radius: var(--radius-full);
  }

  .lines {
    display: grid;
    gap: 6px;
    width: 88px;
  }

  .lines .line {
    width: 100%;
    margin: 0;
  }

  .lines .short {
    width: 60%;
  }

  .t1 {
    top: 6%;
    left: 4%;
    width: 38%;
    rotate: -5deg;
  }

  .t2 {
    top: 0;
    left: 46%;
    width: 32%;
    rotate: 4deg;
  }

  .t3 {
    top: 50%;
    left: 28%;
    width: 34%;
    rotate: -2deg;
  }

  .c1 {
    top: 44%;
    left: 66%;
  }

  .c2 {
    top: 72%;
    left: 2%;
  }

  .pitch {
    max-width: 30rem;
    font-size: clamp(1.75rem, 3.2vw, 2.6rem);
    font-weight: 750;
    letter-spacing: -0.035em;
    line-height: 1.08;
    white-space: pre-line;
  }

  /* A band on top: a small strip of fixed size, so it never covers the pitch */
  @media (width < 880px) {
    .panel {
      gap: var(--s5);
      padding: var(--s6) var(--s5);
    }

    .collage {
      min-height: 0;
      height: 168px;
    }

    .t1 {
      top: 8px;
      left: 0;
      width: 150px;
    }

    .t2 {
      top: 4px;
      left: 164px;
      width: 130px;
    }

    .t3,
    .c2 {
      display: none;
    }

    .c1 {
      top: 60px;
      left: 290px;
    }

    .pitch {
      font-size: var(--t-2xl);
    }
  }

  @media (width < 480px) {
    .panel {
      grid-template-rows: auto auto;
      gap: var(--s8);
      padding-top: var(--s5);
    }

    .collage {
      display: none;
    }
  }
</style>
