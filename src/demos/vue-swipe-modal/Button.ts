import { defineComponent, h, ref, type PropType } from 'vue';
import {
  getButtonClasses,
  normalizeButtonType,
  normalizePressedState,
  type ButtonClassInput,
  type ButtonResponsive,
  type ButtonSize,
  type ButtonType,
  type ButtonVariant,
} from '../../components/button-core';

export const VueButton = defineComponent({
  name: 'VueButton',
  inheritAttrs: false,
  props: {
    variant: {
      type: String as PropType<ButtonVariant>,
      default: 'text',
    },
    size: {
      type: String as PropType<ButtonSize>,
      default: 'default',
    },
    responsive: {
      type: String as PropType<ButtonResponsive>,
      default: undefined,
    },
    type: {
      type: String as PropType<ButtonType>,
      default: 'button',
    },
    pressed: {
      type: Boolean as PropType<boolean | undefined>,
      default: undefined,
    },
    class: {
      type: [String, Array, Object] as PropType<ButtonClassInput>,
      default: undefined,
    },
  },
  setup(props, { attrs, slots, expose }) {
    const elRef = ref<HTMLButtonElement | null>(null);
    expose({ el: elRef });

    return () => {
      const { class: attrClass, 'aria-pressed': ariaPressed, ...restAttrs } = attrs;
      const classes = getButtonClasses({
        variant: props.variant,
        size: props.size,
        responsive: props.responsive,
        extraClass: [props.class, attrClass as ButtonClassInput],
      });
      const resolvedAriaPressed = normalizePressedState(
        props.pressed,
        ariaPressed as boolean | 'true' | 'false' | 'mixed' | undefined,
      );

      return h(
        'button',
        {
          ...restAttrs,
          ref: elRef,
          type: normalizeButtonType(props.type),
          class: classes,
          ...(resolvedAriaPressed !== undefined ? { 'aria-pressed': resolvedAriaPressed } : {}),
        },
        slots.default?.(),
      );
    };
  },
});
