type MediumStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";

type Medium = Readonly<{
  id: string;
  name: string;
  code: string;
  status: MediumStatus;
}>;

type MediumInput = Readonly<{
  name: string;
  code: string;
}>;

export type { Medium, MediumInput, MediumStatus };
