import { useId, type ReactNode } from 'react';
import { Clock } from './Clock';
import { useSingleOpen, type Disclosure } from './disclosure';
import { Memoji } from './memoji/Memoji';
import { profile, reach, sections, type Entry } from './data/profile';

/** Marks a link that leaves the site. */
function Leaves() {
  return (
    <>
      <svg className="leaves" viewBox="0 0 10 10" aria-hidden="true">
        <path d="M2 8l6-6M3.2 2H8v4.8" />
      </svg>
      <span className="unseen"> (opens in a new tab)</span>
    </>
  );
}

function Label({ name, note, leaves }: { name: string; note: string; leaves?: boolean }) {
  return (
    <span className="row__text">
      <span className="row__name">{name}</span>
      <span className="row__comma">, </span>
      <span className="row__note" data-cased={/^i[A-Z]/.test(note) || undefined}>
        {note}
        {leaves && <Leaves />}
      </span>
    </span>
  );
}

function Expandable({
  label,
  aside,
  open,
  onToggle,
  children,
}: Disclosure & { label: ReactNode; aside?: string; children: ReactNode }) {
  const id = useId();
  return (
    <div data-block>
      <button
        type="button"
        className="row"
        aria-expanded={open}
        aria-controls={id}
        onClick={(e) => onToggle(e.currentTarget)}
      >
        {label}
        <svg className="row__plus" viewBox="0 0 10 10" aria-hidden="true">
          <path d="M5 1v8M1 5h8" />
        </svg>
        {aside && <span className="row__aside">{aside}</span>}
      </button>
      <div className="fold" id={id} data-open={open} inert={!open}>
        <div className="fold__body">{children}</div>
      </div>
    </div>
  );
}

function Row({ entry, disclosure }: { entry: Entry; disclosure?: Disclosure }) {
  const external = entry.href?.startsWith('http');
  const label = <Label name={entry.name} note={entry.note} leaves={external} />;
  if (entry.href) {
    return (
      <a data-block className="row" href={entry.href} {...(external && { target: '_blank', rel: 'noreferrer' })}>
        {label}
      </a>
    );
  }
  if (!disclosure || !(entry.details || entry.tags || entry.links)) {
    return (
      <div data-block className="row">
        {label}
        {entry.aside && <span className="row__aside">{entry.aside}</span>}
      </div>
    );
  }
  return (
    <Expandable label={label} aside={entry.aside} {...disclosure}>
      {entry.details?.map((text) => (
        <p key={text}>{text}</p>
      ))}
      {entry.tags && <p className="fold__tags">{entry.tags.join(', ')}</p>}
      {entry.links && (
        <p className="fold__links">
          {entry.links.map((link) => (
            <a key={link.href} href={link.href} target="_blank" rel="noreferrer">
              {link.label}
              <Leaves />
            </a>
          ))}
        </p>
      )}
    </Expandable>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="group" aria-labelledby={id}>
      <h2 data-block id={id}>{title}</h2>
      <div className="group__rows">{children}</div>
    </section>
  );
}

export function App() {
  const disclosure = useSingleOpen();

  return (
    <main>
      <header data-block>
        <h1>{profile.name}</h1>
        <Memoji />
      </header>

      <Group title="Me">
        <p data-block className="intro">{profile.intro}</p>
        <Expandable
          label={<Label {...profile.study} />}
          {...disclosure('about')}
        >
          <img className="portrait" src={profile.photo} alt={profile.photoAlt} decoding="async" />
          {profile.about.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </Expandable>
      </Group>

      {sections.map((section) => (
        <Group key={section.title} title={section.title}>
          {section.entries.map((entry) => (
            <Row key={entry.name} entry={entry} disclosure={disclosure(entry.name)} />
          ))}
        </Group>
      ))}

      <Group title={reach.title}>
        {reach.entries.map((entry) => (
          <Row key={entry.name} entry={entry} />
        ))}
      </Group>

      <footer data-block>
        <div>
          {profile.credit.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
        <div className="footer__place">
          <Clock />
          <p>{profile.location}</p>
        </div>
      </footer>
    </main>
  );
}
