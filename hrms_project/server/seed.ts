import { db } from "./db";
import { users, tasks, messages, attendance, leaveRequests, logs } from "@shared/schema";
import { hashPassword } from "./auth";

async function seed() {
  console.log("Seeding database...");

  try {
    await db.delete(logs);
    await db.delete(leaveRequests);
    await db.delete(attendance);
    await db.delete(messages);
    await db.delete(tasks);
    await db.delete(users);

    type SeedUser = {
      name: string;
      email: string;
      password: string;
      role: "admin" | "hr" | "staff" | "director" | "manager";
      department?: string;
    };

    const candidates: Array<SeedUser | null> = [
      process.env.DEFAULT_ADMIN_EMAIL && process.env.DEFAULT_ADMIN_PASSWORD
        ? { name: "Admin User", email: process.env.DEFAULT_ADMIN_EMAIL, password: process.env.DEFAULT_ADMIN_PASSWORD, role: "admin" }
        : null,
      process.env.DEFAULT_HR_EMAIL && process.env.DEFAULT_HR_PASSWORD
        ? { name: "HR Manager", email: process.env.DEFAULT_HR_EMAIL, password: process.env.DEFAULT_HR_PASSWORD, role: "hr" }
        : null,
      process.env.DEFAULT_STAFF_EMAIL && process.env.DEFAULT_STAFF_PASSWORD
        ? { name: "Staff Member", email: process.env.DEFAULT_STAFF_EMAIL, password: process.env.DEFAULT_STAFF_PASSWORD, role: "staff" }
        : null,
      process.env.DEFAULT_DIRECTOR_EMAIL && process.env.DEFAULT_DIRECTOR_PASSWORD
        ? { name: "Company Director", email: process.env.DEFAULT_DIRECTOR_EMAIL, password: process.env.DEFAULT_DIRECTOR_PASSWORD, role: "director" }
        : null,
      process.env.DEFAULT_MANAGER_EMAIL && process.env.DEFAULT_MANAGER_PASSWORD
        ? { name: "Department Manager", email: process.env.DEFAULT_MANAGER_EMAIL, password: process.env.DEFAULT_MANAGER_PASSWORD, role: "manager", department: "General" }
        : null,
    ];

    const seeds = candidates.filter((c): c is SeedUser => c !== null);

    if (seeds.length === 0) {
      console.warn("No DEFAULT_*_EMAIL / DEFAULT_*_PASSWORD environment variables set. No users seeded.");
    }

    let adminId: number | undefined;
    let staffId: number | undefined;

    for (const seed of seeds) {
      const hashedPassword = await hashPassword(seed.password);
      const [inserted] = await db.insert(users).values({
        name: seed.name,
        email: seed.email,
        password: hashedPassword,
        role: seed.role,
        department: seed.department,
      }).returning();
      if (seed.role === "admin") adminId = inserted.id;
      if (seed.role === "staff") staffId = inserted.id;
    }

    console.log(`Users seeded: ${seeds.length}`);

    if (adminId !== undefined && staffId !== undefined) {
      await db.insert(tasks).values({
        title: "Initial Setup",
        description: "Complete the initial project setup and database configuration.",
        assignedBy: adminId,
        assignedTo: staffId,
        status: "pending",
        priority: "high",
        dueDate: new Date(Date.now() + 86400000),
      });
    }

    console.log("Seeding completed successfully.");
  } catch (err) {
    console.error("Seed failed during execution:", err);
    throw err;
  }
}

seed().catch((err) => {
  console.error("Fatal seed error:", err);
  process.exit(1);
});
