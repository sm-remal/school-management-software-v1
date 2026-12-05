type FormMessageProps = Readonly<{
  id: string;
  message?: string;
}>;

const FormMessage = ({ id, message }: FormMessageProps) =>
  message ? (
    <p id={id} className="mt-1 text-sm text-destructive" role="alert">
      {message}
    </p>
  ) : null;

export { FormMessage };
export type { FormMessageProps };
