// Plan §4.3 and §5.2: colours only come from tokens; pages (routes) and lib/domain use tokens
// for spacing, radius and type as well. lib/ui may use px for hairlines and fine-tuning.

const noColourLiterals = {
  'color-no-hex': true,
  'color-named': 'never',
  'function-disallowed-list': ['rgb', 'rgba', 'hsl', 'hsla', 'hwb', 'lab', 'lch', 'oklab', 'oklch']
};

/** @type {import('stylelint').Config} */
export default {
  extends: ['stylelint-config-standard', 'stylelint-config-html/svelte'],
  rules: {
    ...noColourLiterals,
    'selector-pseudo-class-no-unknown': [true, { ignorePseudoClasses: ['global'] }],
    // Svelte's style:--cols and similar; tokens are kebab-case anyway.
    'custom-property-pattern': null,
    'value-keyword-case': ['lower', { camelCaseSvgKeywords: true }]
  },
  overrides: [
    {
      files: ['src/lib/ui/tokens.css'],
      rules: { 'color-no-hex': null, 'function-disallowed-list': null }
    },
    {
      files: ['src/routes/**', 'src/lib/domain/**'],
      rules: {
        'property-disallowed-list': ['font-family', 'box-shadow'],
        'declaration-property-unit-disallowed-list': {
          '/^(margin|padding|gap|row-gap|column-gap|inset|top|right|bottom|left)/': [
            'px',
            'rem',
            'em'
          ],
          '/^border-.*radius$/': ['px', 'rem', 'em'],
          'font-size': ['px', 'rem', 'em']
        }
      }
    }
  ]
};
