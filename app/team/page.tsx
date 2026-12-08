import type { Metadata } from "next";
import Image from "next/image";
import { Footer } from "@/components/footer";
import { Navbar } from "@/components/navbar";
import { Reveal } from "@/components/reveal";
import { getSessionUser } from "@/lib/session";

const team = [
  { name: "Famous Okpor", role: "Chief Executive Officer & Managing Director", image: "/famous-okpor-ceo.jpeg" },
  { name: "Peres Ogeinne", role: "General Manager", image: "/peres-ogeinne-general-manager.jpeg" },
  { name: "Ogbeivor-Abieu Ifeanyichukwu Evergreen", role: "Manager", image: "/ogbeivor-abieu-ifeanyichukwu-evergreen-manager.jpeg" },
  { name: "Blessing Okpor", role: "Business Auditor", image: "/blessing-okpor-business-auditor.jpeg" }
];

export const metadata: Metadata = {
  title: "Team | Famocity Group Ltd",
  description:
    "Meet Famous Okpor, Chief Executive Officer and Managing Director; Peres Ogeinne, General Manager; and the leadership team behind Famocity Group Ltd.",
  openGraph: {
    title: "Leadership Team | Famocity Group Ltd",
    description:
      "Meet Famous Okpor, Chief Executive Officer and Managing Director; Peres Ogeinne, General Manager; and the leadership team behind Famocity Group Ltd.",
    images: [{ url: "/famous-okpor-ceo.jpeg", alt: "Famous Okpor, Chief Executive Officer and Managing Director" }]
  },
  alternates: {
    canonical: "/team"
  }
};

const teamPageSchema = {
  "@context": "https://schema.org",
  "@type": "CollectionPage",
  name: "Famocity Group Ltd Leadership Team",
  url: "https://famocitygroup.org/team",
  mainEntity: {
    "@type": "ItemList",
    itemListElement: team.map((member, position) => ({
      "@type": "ListItem",
      position: position + 1,
      item: {
        "@type": "Person",
        name: member.name,
        jobTitle: member.role,
        image: `https://famocitygroup.org${member.image}`,
        worksFor: { "@id": "https://famocitygroup.org/#organization" }
      }
    }))
  }
};

export default async function TeamPage() {
  const user = await getSessionUser();

  return (
    <main className="bg-white">
      <Navbar userEmail={user?.email} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(teamPageSchema) }} />

      <section className="section-surface pb-16 pt-36 sm:pb-20 sm:pt-40">
        <div className="section-shell">
          <Reveal variant="slide-left">
            <span className="section-label">Team</span>
            <h1 className="section-title max-w-4xl">People driving trust, structure, and execution.</h1>
            <p className="section-copy">
              Famocity Group Ltd is led by people focused on clarity, accountability, and long-term value creation.
            </p>
          </Reveal>

          <div className="mt-12 grid auto-rows-fr gap-6 sm:grid-cols-2 xl:grid-cols-4">
            {team.map((member, index) => (
              <Reveal key={member.name} delay={0.08 * index} variant="card">
                <article className="glass-card group flex h-full flex-col overflow-hidden p-4">
                  <div className="relative aspect-square overflow-hidden rounded-2xl bg-slate-100">
                    <Image src={member.image} alt={member.name} fill className="object-cover transition duration-500 group-hover:scale-105" sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 25vw" />
                  </div>
                  <div className="flex flex-1 flex-col px-2 pb-2 pt-5">
                    <h2 className="text-xl font-semibold leading-8 text-slate-900">{member.name}</h2>
                    <p className="mt-auto pt-2 text-xs font-semibold uppercase leading-5 tracking-[0.16em] text-[#9b7b26]">{member.role}</p>
                  </div>
                </article>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      <Footer />
    </main>
  );
}
