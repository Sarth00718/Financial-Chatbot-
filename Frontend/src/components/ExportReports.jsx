import { Download } from 'lucide-react'
import { Dropdown } from './ui/Controls'
import toast from 'react-hot-toast'
export default function ExportReports({ messages, conversationTitle }) {
  messages = messages.map((m) => {
    let content = m.content
    if (m.role === 'assistant' && content.startsWith('{')) {
      try {
        content = JSON.parse(content).answer || content
      } catch {
        /* Plain text */
      }
    }
    if (m.citations?.length)
      content +=
        '\n\nSources\n' +
        m.citations
          .map((c, i) =>
            [c.sourceId || i + 1, c.filename, c.sheet, c.page !== 'N/A' && c.page, c.snippet]
              .filter(Boolean)
              .join(' · '),
          )
          .join('\n')
    return { ...m, content }
  })
  const exportToPDF = async () => {
    const { jsPDF } = await import('jspdf')
    const doc = new jsPDF()
    const pageWidth = doc.internal.pageSize.getWidth()
    const pageHeight = doc.internal.pageSize.getHeight()
    const margin = 20
    let yPosition = margin

    doc.setFontSize(20)
    doc.setTextColor(8, 116, 90)
    const titleLines = doc.splitTextToSize(
      (conversationTitle || 'Financial AI Chat Report').replaceAll('₹', 'INR '),
      pageWidth - 2 * margin,
    )
    doc.text(titleLines, margin, yPosition)
    yPosition += 10 * titleLines.length

    doc.setFontSize(10)
    doc.setTextColor(100, 100, 100)
    doc.text(`Generated: ${new Date().toLocaleString()}`, margin, yPosition)
    yPosition += 15

    doc.setFontSize(11)
    messages.forEach((msg) => {
      if (msg.role === 'system') return

      if (yPosition > pageHeight - 40) {
        doc.addPage()
        yPosition = margin
      }

      doc.setFontSize(12)
      doc.setTextColor(8, 116, 90)
      const roleText = msg.role === 'user' ? 'You' : 'AI Assistant'
      doc.text(roleText, margin, yPosition)
      yPosition += 7

      doc.setFontSize(10)
      doc.setTextColor(50, 50, 50)
      const lines = doc.splitTextToSize(msg.content.replaceAll('₹', 'INR '), pageWidth - 2 * margin)

      lines.forEach((line) => {
        if (yPosition > pageHeight - 30) {
          doc.addPage()
          yPosition = margin
        }
        doc.text(line, margin, yPosition)
        yPosition += 5
      })

      yPosition += 10
    })

    const totalPages = doc.internal.getNumberOfPages()
    for (let i = 1; i <= totalPages; i++) {
      doc.setPage(i)
      doc.setFontSize(8)
      doc.setTextColor(150, 150, 150)
      doc.text(`Page ${i} of ${totalPages} | FinChat AI Report`, pageWidth / 2, pageHeight - 10, {
        align: 'center',
      })
    }

    doc.save(`${conversationTitle || 'chat'}_${new Date().toISOString().split('T')[0]}.pdf`)
  }

  const exportToMarkdown = () => {
    let markdown = `# ${conversationTitle || 'Financial AI Chat Report'}\n\n`
    markdown += `**Generated:** ${new Date().toLocaleString()}\n\n---\n\n`

    messages.forEach((msg) => {
      if (msg.role === 'system') return
      const role = msg.role === 'user' ? '**You**' : '**AI Assistant**'
      markdown += `${role}\n\n${msg.content}\n\n---\n\n`
    })

    const blob = new Blob([markdown], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${conversationTitle || 'chat'}_${new Date().toISOString().split('T')[0]}.md`
    link.click()
    URL.revokeObjectURL(url)
  }

  const exportToDocx = async () => {
    const { Document, Packer, Paragraph, TextRun, HeadingLevel } = await import('docx')
    const { default: saveAs } = await import('file-saver')
    const children = [
      new Paragraph({
        text: conversationTitle || 'Financial AI Chat Report',
        heading: HeadingLevel.HEADING_1,
      }),
      new Paragraph({
        children: [
          new TextRun({ text: `Generated: ${new Date().toLocaleString()}`, italics: true }),
        ],
      }),
      new Paragraph({ text: '' }),
    ]

    messages.forEach((msg) => {
      if (msg.role === 'system') return
      children.push(
        new Paragraph({
          text: msg.role === 'user' ? 'You' : 'AI Assistant',
          heading: HeadingLevel.HEADING_2,
        }),
        new Paragraph({ text: msg.content }),
        new Paragraph({ text: '' }),
      )
    })

    const doc = new Document({ sections: [{ children }] })
    const blob = await Packer.toBlob(doc)
    saveAs(blob, `${conversationTitle || 'chat'}_${new Date().toISOString().split('T')[0]}.docx`)
  }

  function handle(fn) {
    return () =>
      Promise.resolve()
        .then(fn)
        .catch(() => toast.error('Export failed. Try another format.'))
  }
  return (
    <Dropdown
      label="Export"
      icon={Download}
      items={[
        ['Export PDF', handle(exportToPDF)],
        ['Export Word', handle(exportToDocx)],
        ['Export Markdown', handle(exportToMarkdown)],
      ]}
    />
  )
}
