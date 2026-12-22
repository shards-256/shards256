import type { ContentBlock, Tone } from "@/lib/content/blocks";
import { cn } from "@/lib/cn";

/** Class names a surface provides to style blocks; every surface uses the same markup. */
export type BlockClassNames = Readonly<Record<string, string>>;

interface BlockRendererProps {
  block: ContentBlock;
  classes: BlockClassNames;
  tones: Readonly<Partial<Record<Tone, string>>>;
}

/** Renders one structured content block with the classes of the surface it sits on. */
export function BlockRenderer({ block, classes, tones }: BlockRendererProps) {
  const tone = (value: Tone | undefined) => tones[value ?? "default"];

  switch (block.kind) {
    case "text":
      return <p className={cn(classes.text, tone(block.tone))}>{block.text}</p>;

    case "heading":
      return <p className={classes.heading}>{block.text}</p>;

    case "list":
      return (
        <ul className={classes.list}>
          {block.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      );

    case "steps":
      return (
        <ol className={classes.steps}>
          {block.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
      );

    case "pairs":
      return (
        <dl className={classes.pairs}>
          {block.rows.map((row) => (
            <div key={row.label} className={classes.pair}>
              <dt>{row.label}</dt>
              <dd className={tone(row.tone)}>{row.value}</dd>
            </div>
          ))}
        </dl>
      );

    case "table":
      return (
        <div className={classes.tableWrap}>
          <table className={classes.table}>
            <thead>
              <tr>
                {block.columns.map((column) => (
                  <th key={column} scope="col">
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row) => (
                <tr key={row.join("|")}>
                  {row.map((cell, index) => (
                    <td key={`${index}-${cell}`}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );

    case "status":
      return (
        <ul className={classes.status}>
          {block.items.map((item) => (
            <li key={item.label} className={classes.statusItem}>
              <span className={classes.statusLabel}>{item.label}</span>
              <span className={cn(classes.statusState, tone(item.tone))}>{item.state}</span>
              <span className={classes.statusNote}>{item.note}</span>
            </li>
          ))}
        </ul>
      );

    case "code":
      return (
        <pre className={classes.code}>
          <code>{block.code}</code>
        </pre>
      );
  }
}

interface BlockListProps extends Omit<BlockRendererProps, "block"> {
  blocks: readonly ContentBlock[];
}

export function BlockList({ blocks, ...styling }: BlockListProps) {
  return (
    <>
      {blocks.map((block, index) => (
        <BlockRenderer key={index} block={block} {...styling} />
      ))}
    </>
  );
}
