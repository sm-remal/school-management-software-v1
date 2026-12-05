type GroupStreamStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";

type GroupStream = Readonly<{
  id: string;
  name: string;
  code: string;
  description: string | null;
  status: GroupStreamStatus;
}>;

type GroupStreamInput = Readonly<{
  name: string;
  code: string;
  description?: string | null;
}>;

export type { GroupStream, GroupStreamInput, GroupStreamStatus };
