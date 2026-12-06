// Compact attribution for Wikipedia text and Wikimedia Commons photos. The licence is always visible in the summary line;
// the expandable part names the article, the authors' page (edit history), the licence link and says the text was shortened.
// Photo credit is kept separate from the text credit because the two have different authors and licences.
import { ExternalLink } from 'lucide-react';

const CC_BY_SA = 'https://creativecommons.org/licenses/by-sa/4.0/';
const ext = { target: '_blank', rel: 'noreferrer noopener' };

export default function SourceCredit({ info }) {
  if (!info || (!info.extract && !info.photo)) return null;
  const photo = info.photo;
  const license = info.license || 'CC BY-SA 4.0';
  const historyUrl = info.historyUrl || (info.title ? `https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(String(info.title).replace(/ /g, '_'))}&action=history` : info.pageUrl);
  return (
    <details className="credit">
      <summary>
        <span>Source and licence</span>
        <span className="muted">{info.extract ? `Wikipedia, ${license}` : 'Wikimedia Commons'}{photo && info.extract ? ' · photo credit inside' : ''}</span>
      </summary>
      <div className="credit-body">
        {info.extract && (
          <p>
            <b>Text.</b> Introduction of the Wikipedia article <a className="link" href={info.pageUrl} {...ext}>{info.title || 'article'} <ExternalLink size={11} aria-hidden="true" /></a> by{' '}
            <a className="link" href={historyUrl} {...ext}>Wikipedia contributors</a>, licensed under <a className="link" href={info.licenseUrl || CC_BY_SA} {...ext}>{license}</a>.
            {info.excerpted !== false && ' Shortened for display; the full text is at the link.'}
          </p>
        )}
        {photo && (
          <p>
            <b>Photo.</b> <a className="link" href={photo.pageUrl} {...ext}>File on Wikimedia Commons <ExternalLink size={11} aria-hidden="true" /></a>
            {photo.author ? <> by {photo.author}</> : null}, {photo.licenseUrl ? <a className="link" href={photo.licenseUrl} {...ext}>{photo.license}</a> : photo.license}.
          </p>
        )}
      </div>
    </details>
  );
}
