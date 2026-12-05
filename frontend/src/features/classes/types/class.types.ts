type ClassStatus = "ACTIVE" | "INACTIVE" | "ARCHIVED";
type SchoolClass = Readonly<{
	id: string;
	branchId: string;
	name: string;
	code: string | null;
	displayOrder: number;
	status: ClassStatus;
}>;
type ClassInput = Readonly<{
	name: string;
	code?: string | null;
	displayOrder: number;
}>;
export type { ClassInput, ClassStatus, SchoolClass };
