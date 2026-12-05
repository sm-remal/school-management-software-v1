// Organization profile and logo. See docs/ORGANIZATION.md.

type AuditContext = Readonly<{
  actorId: string | null;
  requestId: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}>;

type OrganizationRow = Readonly<{
  id: string;
  name: string;
  legalName: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  address: string | null;
  logoFileId: string | null;
}>;

type OrganizationProfile = Omit<OrganizationRow, "logoFileId"> &
  Readonly<{
    hasLogo: boolean;
    // Changes when the logo changes, so the screen can refresh a cached image.
    logoVersion: string | null;
  }>;

type UpdateOrganizationInput = Readonly<{
  name?: string | undefined;
  legalName?: string | null | undefined;
  email?: string | null | undefined;
  phone?: string | null | undefined;
  website?: string | null | undefined;
  address?: string | null | undefined;
}>;

type StoredLogo = Readonly<{
  id: string;
  relativePath: string;
  mimeType: string;
  status: string;
  checksum: string | null;
}>;

type NewLogoFile = Readonly<{
  id: string;
  uploadedById: string;
  originalName: string;
  storedName: string;
  relativePath: string;
  mimeType: string;
  extension: string;
  sizeBytes: number;
  checksum: string;
}>;

type OrganizationRepository = Readonly<{
  find(): Promise<OrganizationRow | null>;
  update(id: string, data: UpdateOrganizationInput): Promise<OrganizationRow>;
  findFile(fileId: string): Promise<StoredLogo | null>;
  // One transaction: create the file record, point the organization at it,
  // and mark the previous logo file deleted.
  replaceLogo(
    organizationId: string,
    file: NewLogoFile,
    previousFileId: string | null,
  ): Promise<void>;
  removeLogo(organizationId: string, previousFileId: string): Promise<void>;
}>;

export type {
  AuditContext,
  NewLogoFile,
  OrganizationProfile,
  OrganizationRepository,
  OrganizationRow,
  StoredLogo,
  UpdateOrganizationInput,
};
