import bcrypt from "bcrypt";
import { loadBootstrapManifest } from "../src/modules/roles-permissions/bootstrap-config";

const confirmationValue = "INITIALIZE_MARKAJUL_FURKAN";

const readOption = (name: string): string | undefined => {
  const optionIndex = process.argv.indexOf(name);
  return optionIndex >= 0 ? process.argv[optionIndex + 1] : undefined;
};

const validateOnly = process.argv.includes("--validate-only");
const manifestPath = readOption("--config") ?? process.env.BOOTSTRAP_CONFIG_PATH;

if (!manifestPath) {
  throw new Error(
    "Bootstrap manifest path is required. Set BOOTSTRAP_CONFIG_PATH or pass --config <path>.",
  );
}

const manifest = await loadBootstrapManifest(manifestPath);

if (validateOnly) {
  console.info(
    `Bootstrap manifest is valid: ${manifest.branches.length} branches, ${manifest.roles.length} roles`,
  );
  process.exitCode = 0;
} else {
  if (process.env.BOOTSTRAP_CONFIRM !== confirmationValue) {
    throw new Error(
      `Set BOOTSTRAP_CONFIRM=${confirmationValue} to authorize database initialization.`,
    );
  }

  const temporaryPassword = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!temporaryPassword || temporaryPassword.length < 12) {
    throw new Error("BOOTSTRAP_ADMIN_PASSWORD must contain at least 12 characters.");
  }

  const [{ default: config }, { disconnectDatabase, prisma }] = await Promise.all([
    import("../src/config"),
    import("../src/lib/prisma"),
  ]);
  const passwordHash = await bcrypt.hash(temporaryPassword, config.bcrypt_salt_rounds);

  try {
    await prisma.$transaction(
      async (transaction) => {
        const organizationInput = manifest.organization;
        const organizationData = {
          name: organizationInput.name,
          legalName: organizationInput.legalName ?? null,
          code: organizationInput.code,
          email: organizationInput.email ?? null,
          phone: organizationInput.phone ?? null,
          website: organizationInput.website ?? null,
          address: organizationInput.address ?? null,
          timezone: organizationInput.timezone,
          currency: organizationInput.currency,
        };
        const organization = await transaction.organization.upsert({
          where: { code: organizationInput.code },
          create: organizationData,
          update: organizationData,
          select: { id: true },
        });

        const branchesByCode = new Map<string, { id: string }>();
        for (const branchInput of manifest.branches) {
          const branchData = {
            code: branchInput.code,
            name: branchInput.name,
            email: branchInput.email ?? null,
            phone: branchInput.phone ?? null,
            address: branchInput.address ?? null,
            city: branchInput.city ?? null,
            isHeadOffice: branchInput.isHeadOffice,
          };
          const existingBranch = await transaction.branch.findUnique({
            where: { code: branchInput.code },
            select: { id: true, organizationId: true },
          });

          if (existingBranch && existingBranch.organizationId !== organization.id) {
            throw new Error(`Branch code belongs to another organization: ${branchInput.code}`);
          }

          const branch = await transaction.branch.upsert({
            where: { code: branchInput.code },
            create: { ...branchData, organizationId: organization.id },
            update: branchData,
            select: { id: true },
          });
          branchesByCode.set(branchInput.code, branch);
        }

        const { permissionCatalogue } = await import(
          "../src/modules/roles-permissions/permission-catalogue"
        );

        // Batched so the seed stays well inside the transaction timeout on a
        // remote database: create what is missing in one statement, update
        // only definitions whose text changed.
        const existingPermissions = new Map(
          (
            await transaction.permission.findMany({
              select: { code: true, module: true, action: true, description: true },
            })
          ).map((permission) => [permission.code, permission]),
        );
        await transaction.permission.createMany({
          data: permissionCatalogue
            .filter((definition) => !existingPermissions.has(definition.code))
            .map((definition) => ({ ...definition })),
          skipDuplicates: true,
        });
        for (const definition of permissionCatalogue) {
          const existing = existingPermissions.get(definition.code);
          if (
            existing &&
            (existing.module !== definition.module ||
              existing.action !== definition.action ||
              existing.description !== definition.description)
          ) {
            await transaction.permission.update({
              where: { code: definition.code },
              data: {
                module: definition.module,
                action: definition.action,
                description: definition.description,
              },
            });
          }
        }
        const permissionsByCode = new Map<string, { id: string }>(
          (
            await transaction.permission.findMany({
              where: { code: { in: permissionCatalogue.map((definition) => definition.code) } },
              select: { id: true, code: true },
            })
          ).map((permission) => [permission.code, { id: permission.id }]),
        );

        const rolesByCode = new Map<string, { id: string }>();
        for (const roleInput of manifest.roles) {
          const { permissionCodes } = roleInput;
          const roleData = {
            code: roleInput.code,
            name: roleInput.name,
            description: roleInput.description ?? null,
            isSystem: roleInput.isSystem,
          };
          const role = await transaction.role.upsert({
            where: { code: roleData.code },
            create: roleData,
            update: {
              name: roleData.name,
              description: roleData.description,
              isSystem: roleData.isSystem,
            },
            select: { id: true },
          });
          rolesByCode.set(roleData.code, role);

          const grants = permissionCodes.map((permissionCode) => {
            const permission = permissionsByCode.get(permissionCode);
            if (!permission) {
              throw new Error(`Permission was not initialized: ${permissionCode}`);
            }
            return { roleId: role.id, permissionId: permission.id };
          });
          // Grants are only added here, never removed (same as before).
          await transaction.rolePermission.createMany({ data: grants, skipDuplicates: true });
        }

        const adminInput = manifest.initialAdmin;
        const identityMatches = await transaction.user.findMany({
          where: {
            OR: [
              ...(adminInput.email ? [{ email: adminInput.email }] : []),
              ...(adminInput.phone ? [{ phone: adminInput.phone }] : []),
            ],
          },
          select: { id: true, passwordHash: true },
        });

        if (identityMatches.length > 1) {
          throw new Error("Initial admin email and phone belong to different existing users.");
        }

        const existingAdmin = identityMatches[0];
        const admin = existingAdmin
          ? await transaction.user.update({
              where: { id: existingAdmin.id },
              data: {
                name: adminInput.name,
                ...(adminInput.email ? { email: adminInput.email } : {}),
                ...(adminInput.phone ? { phone: adminInput.phone } : {}),
                ...(existingAdmin.passwordHash
                  ? {}
                  : { passwordHash, mustChangePassword: true, status: "ACTIVE" }),
              },
              select: { id: true },
            })
          : await transaction.user.create({
              data: {
                name: adminInput.name,
                email: adminInput.email ?? null,
                phone: adminInput.phone ?? null,
                passwordHash,
                mustChangePassword: true,
                status: "ACTIVE",
              },
              select: { id: true },
            });

        await transaction.userBranch.updateMany({
          where: { userId: admin.id, isDefault: true },
          data: { isDefault: false },
        });

        for (const branchCode of adminInput.branchCodes) {
          const branch = branchesByCode.get(branchCode);
          if (!branch) {
            throw new Error(`Branch was not initialized: ${branchCode}`);
          }

          await transaction.userBranch.upsert({
            where: { userId_branchId: { userId: admin.id, branchId: branch.id } },
            create: {
              userId: admin.id,
              branchId: branch.id,
              isDefault: branchCode === adminInput.defaultBranchCode,
            },
            update: { isDefault: branchCode === adminInput.defaultBranchCode },
          });
        }

        const role = rolesByCode.get(adminInput.roleCode);
        if (!role) {
          throw new Error(`Role was not initialized: ${adminInput.roleCode}`);
        }

        const existingRoleLinks = await transaction.userRole.findMany({
          where: { userId: admin.id, roleId: role.id },
          select: { branchId: true },
        });
        const desiredBranchIds = new Set<string | null>();
        if (adminInput.roleScope === "global") {
          desiredBranchIds.add(null);
        } else {
          for (const branchCode of adminInput.branchCodes) {
            const branch = branchesByCode.get(branchCode);
            if (!branch) {
              throw new Error(`Branch was not initialized: ${branchCode}`);
            }
            desiredBranchIds.add(branch.id);
          }
        }

        if (existingRoleLinks.some((link) => !desiredBranchIds.has(link.branchId))) {
          throw new Error(
            "Existing initial-admin role scope conflicts with the manifest; review it manually.",
          );
        }

        if (adminInput.roleScope === "global") {
          if (!existingRoleLinks.some((link) => link.branchId === null)) {
            await transaction.userRole.create({
              data: { userId: admin.id, roleId: role.id, branchId: null },
            });
          }
        } else {
          for (const branchCode of adminInput.branchCodes) {
            const branch = branchesByCode.get(branchCode);
            if (!branch) {
              throw new Error(`Branch was not initialized: ${branchCode}`);
            }

            await transaction.userRole.upsert({
              where: {
                userId_roleId_branchId: {
                  userId: admin.id,
                  roleId: role.id,
                  branchId: branch.id,
                },
              },
              create: { userId: admin.id, roleId: role.id, branchId: branch.id },
              update: {},
            });
          }
        }
      },
      {
        maxWait: 15_000,
        timeout: 60_000,
      },
    );

    console.info("Bootstrap completed successfully without exposing credentials.");
  } finally {
    await disconnectDatabase();
  }
}
