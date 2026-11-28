import { getFunctionName } from "convex/server";
const fixtures = Array.from({ length: 125 }, (_, i) => ({ _id: "synthetic-" + i, _creationTime: 1000 + i, publicApplicantNumber: i + 1, name: "Synthetic " + i, age: 28, gender: i % 2 ? "female" : "male", email: i + "@example.invalid", phone: "555-0100", maritalStatus: "single", education: "bachelor", job: "Engineer", status: "pending", backgroundCheck: "pending", createdAt: 1, adminNotes: "History preserved" }));
export function useQuery(ref: Parameters<typeof getFunctionName>[0]) {
  const name = getFunctionName(ref);
  if (name === "registrations:getAll") return fixtures;
  if (name === "interests:getByRegistration") return { inbound: [], outbound: [] };
  return [];
}
export function useMutation() { return async () => { throw new Error("Lifecycle mutations forbidden in synthetic label test"); }; }
