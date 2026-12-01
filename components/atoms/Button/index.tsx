import type { ComponentProps, FunctionComponent, ReactNode } from "react";
import clsx from "clsx/lite";
import { Link } from "@/lib/i18n/navigation";
import Icon, { type IconName } from "@/components/atoms/Icon";
import styles from "./styles.module.css";

interface ButtonBaseProps {
  /** `pill` is the header's share trigger, and has a size of its own. */
  variant?: "primary" | "secondary" | "pill";
  /** Ignored by `pill`. */
  size?: "small" | "medium" | "large";
  /** Decorative icon before the label. */
  icon?: IconName;
  /** Decorative icon after the label. */
  iconEnd?: IconName;
  className?: string;
  children?: ReactNode;
}

type ButtonElementProps = ButtonBaseProps &
  Omit<ComponentProps<"button">, keyof ButtonBaseProps> & { href?: undefined };

type ButtonLinkProps = ButtonBaseProps &
  Omit<ComponentProps<typeof Link>, keyof ButtonBaseProps>;

/** A link when given an `href`, a button otherwise. */
export type ButtonProps = ButtonElementProps | ButtonLinkProps;

const Button: FunctionComponent<ButtonProps> = ({
  variant = "primary",
  size = "medium",
  icon,
  iconEnd,
  className,
  children,
  ...props
}) => {
  const classes = clsx(
    styles.button,
    styles[variant],
    variant !== "pill" && styles[size],
    className
  );

  const content = (
    <>
      {icon && <Icon name={icon} aria-hidden />}
      <span>{children}</span>
      {iconEnd && <Icon name={iconEnd} aria-hidden />}
    </>
  );

  if (props.href !== undefined) {
    return (
      <Link {...props} className={classes}>
        {content}
      </Link>
    );
  }

  return (
    <button type="button" {...props} className={classes}>
      {content}
    </button>
  );
};

export default Button;
