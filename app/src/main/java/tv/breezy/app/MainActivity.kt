package tv.breezy.app

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

data class Channel(val name: String, val genre: String, val about: String, val color: String)

class MainActivity : Activity() {
    private val channels = listOf(
        Channel("Ocean World", "Documentary", "A calm look at life beneath the waves.", "#1D5C73"),
        Channel("City News", "News", "Sample local and world headlines.", "#6B2D3C"),
        Channel("Kids Corner", "Kids", "Sample cartoons and stories.", "#5A3F8F"),
        Channel("Classic Films", "Movies", "Sample classic movies.", "#7A4B16"),
        Channel("Game Day", "Sports", "Sample sports coverage.", "#1F6145"),
        Channel("Easy Beats", "Music", "Sample music videos.", "#8A3B22")
    )
    private lateinit var home: View
    private lateinit var heroTitle: TextView
    private lateinit var heroText: TextView
    private var lastFocus: View? = null
    private var onHome = true

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        home = buildHome()
        setContentView(home)
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun text(value: String, size: Float, bold: Boolean = false) = TextView(this).apply {
        text = value
        textSize = size
        setTextColor(Color.WHITE)
        if (bold) typeface = Typeface.DEFAULT_BOLD
        setPadding(0, dp(4), 0, dp(4))
    }

    private fun column() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(48), dp(24), dp(48), dp(24))
        setBackgroundColor(Color.parseColor("#0C1420"))
    }

    private fun button(label: String, color: String, width: Int, height: Int, action: () -> Unit): Button {
        val shape = GradientDrawable().apply {
            setColor(Color.parseColor(color))
            cornerRadius = dp(10).toFloat()
        }
        return Button(this).apply {
            text = label
            isAllCaps = false
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
            background = shape
            stateListAnimator = null
            isFocusable = true
            layoutParams = LinearLayout.LayoutParams(dp(width), dp(height)).apply {
                setMargins(dp(6), dp(6), dp(6), dp(6))
            }
            setOnClickListener { action() }
            setOnFocusChangeListener { _, focused ->
                shape.setStroke(if (focused) dp(3) else 0, Color.WHITE)
                scaleX = if (focused) 1.06f else 1f
                scaleY = scaleX
            }
        }
    }

    private fun buildHome(): View {
        val page = column()
        val nav = LinearLayout(this)
        nav.addView(text("Breezy TV", 24f, true).apply {
            setTextColor(Color.parseColor("#5EE0C8"))
            setPadding(0, 0, dp(24), 0)
        })
        for (name in listOf("Home", "Search", "My Lists", "Apps", "Settings")) {
            nav.addView(button(name, "#1D2A3D", 110, 44) {
                if (name != "Home") showMessage(name, "This comes in a later build.")
            })
        }
        page.addView(nav)

        heroTitle = text(channels[0].name, 34f, true)
        heroText = text(channels[0].about, 16f)
        page.addView(heroTitle)
        page.addView(heroText)

        addRow(page, "Featured", channels)
        addRow(page, "News and Sports", channels.filter { it.genre == "News" || it.genre == "Sports" })
        addRow(page, "Movies and Family", channels.filter { it.genre == "Movies" || it.genre == "Kids" })

        return ScrollView(this).apply {
            setBackgroundColor(Color.parseColor("#0C1420"))
            addView(page)
        }
    }

    private fun addRow(page: LinearLayout, title: String, items: List<Channel>) {
        page.addView(text(title, 18f, true))
        val row = LinearLayout(this).apply { setPadding(dp(4), dp(4), dp(4), dp(4)) }
        for (channel in items) {
            val card = button("${channel.name}\n${channel.genre}", channel.color, 200, 112) {
                showMessage(channel.name, channel.about + "\n\nSample only. Playback comes in a later build.")
            }
            val highlight = card.onFocusChangeListener
            card.setOnFocusChangeListener { view, focused ->
                highlight.onFocusChange(view, focused)
                if (focused) {
                    heroTitle.text = channel.name
                    heroText.text = channel.about
                }
            }
            row.addView(card)
        }
        page.addView(HorizontalScrollView(this).apply { addView(row) })
    }

    private fun showMessage(title: String, message: String) {
        lastFocus = currentFocus
        onHome = false
        val page = column()
        page.addView(text(title, 34f, true))
        page.addView(text(message, 18f))
        val back = button("Back", "#1D2A3D", 160, 52) { showHome() }
        page.addView(back)
        setContentView(page)
        back.requestFocus()
    }

    private fun showHome() {
        onHome = true
        setContentView(home)
        home.post { lastFocus?.requestFocus() }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (onHome) super.onBackPressed() else showHome()
    }
}
