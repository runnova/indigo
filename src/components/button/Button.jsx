export function Button({
  onClick,
  children,
  variant = "default",
  size = "md",
  disabled = false,
  className = "",
  style = {},
  ...rest
}) {
  const baseClasses = [
    "inline-flex",
    "items-center",
    "justify-center",
    "rounded-md",
    "text-sm",
    "font-medium",
    "transition-colors",
    "focus-visible:outline-none",
    "focus-visible:ring-2",
    "focus-visible:ring-offset-2",
    "focus-visible:ring-primary",
    "disabled:opacity-50",
    "disabled:pointer-events-none",
    "shadow-sm",
  ];

  const sizeClasses = {
    sm: "h-8 py-1 px-2 text-xs",
    md: "h-9 py-2 px-3 text-base",
    lg: "h-10 py-2 px-4 text-lg",
  };

  const variantClasses = {
    default: "border bg-primary text-primary-foreground hover:bg-primary/90",
    primary: "bg-primary text-primary-foreground hover:bg-primary/90",
    secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/90",
    danger: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
    ghost: "hover:bg-accent hover:text-accent-foreground",
  };

  const classes = [
    ...baseClasses,
    sizeClasses[size],
    variantClasses[variant],
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const handleClick = (e) => {
    if (!disabled && onClick) {
      onClick(e);
    }
  };

  return (
    <button
      onClick={handleClick}
      disabled={disabled}
      className={classes}
      style={style}
      {...rest}
    >
      {children}
    </button>
  );
}

export function PrimaryButton({ onClick, children, className, style, ...rest }) {
  return (
    <Button
      variant="primary"
      onClick={onClick}
      className={className}
      style={style}
      {...rest}
    >
      {children}
    </Button>
  );
}

export function SecondaryButton({ onClick, children, className, style, ...rest }) {
  return (
    <Button
      variant="secondary"
      onClick={onClick}
      className={className}
      style={style}
      {...rest}
    >
      {children}
    </Button>
  );
}

export function GhostButton({ onClick, children, className, style, ...rest }) {
  return (
    <Button
      variant="ghost"
      onClick={onClick}
      className={className}
      style={style}
      {...rest}
    >
      {children}
    </Button>
  );
}

export function DangerButton({ onClick, children, className, style, ...rest }) {
  return (
    <Button
      variant="danger"
      onClick={onClick}
      className={className}
      style={style}
      {...rest}
    >
      {children}
    </Button>
  );
}

export function SmallButton({ onClick, children, className, style, ...rest }) {
  return (
    <Button
      size="sm"
      variant="default"
      onClick={onClick}
      className={className}
      style={style}
      {...rest}
    >
      {children}
    </Button>
  );
}

export function LargeButton({ onClick, children, className, style, ...rest }) {
  return (
    <Button
      size="lg"
      variant="default"
      onClick={onClick}
      className={className}
      style={style}
      {...rest}
    >
      {children}
    </Button>
  );
}
