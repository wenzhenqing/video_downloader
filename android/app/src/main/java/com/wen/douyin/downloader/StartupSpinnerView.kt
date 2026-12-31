package com.wen.douyin.downloader

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.view.View
import android.view.animation.LinearInterpolator

/**
 * 启动加载图标：与 PC 端（electron/main.js 的 loadingPage）完全一致的 12 叶片旋转 spinner。
 * 尺寸/颜色按原 CSS 的 em 比例折算（em=28dp）；叶片依次亮起并线性淡出，1s 转一圈（每片延迟 1/12s，旋转 30°）。
 */
class StartupSpinnerView(context: Context) : View(context) {
    private val density = resources.displayMetrics.density
    private val em = 28f * density
    private val bladeW = 0.074f * em
    private val bladeH = 0.2777f * em
    private val bladeRadius = 0.0555f * em
    private val bladeTopOffset = 0.2222f * em

    private val bladePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#69717D")
    }
    private val bladeRect = RectF()
    private var phase = 0f
    private var animator: ValueAnimator? = null

    init {
        animator = ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 1000L
            interpolator = LinearInterpolator()
            repeatCount = ValueAnimator.INFINITE
            addUpdateListener {
                phase = it.animatedValue as Float
                invalidate()
            }
        }
    }

    override fun onMeasure(widthMeasureSpec: Int, heightMeasureSpec: Int) {
        val size = em.toInt()
        setMeasuredDimension(
            resolveSize(size, widthMeasureSpec),
            resolveSize(size, heightMeasureSpec),
        )
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        val cx = width / 2f
        val cy = height / 2f
        bladeRect.set(
            cx - bladeW / 2f,
            cy + bladeTopOffset,
            cx + bladeW / 2f,
            cy + bladeTopOffset + bladeH,
        )
        for (i in 0 until 12) {
            // 与 CSS 一致：第 i 片延迟 i/12 秒开始淡出（1s 线性从 #69717D 到透明）
            val t = ((phase - i / 12f) % 1f + 1f) % 1f
            val alpha = ((1f - t) * 255f).toInt().coerceIn(0, 255)
            if (alpha == 0) continue
            bladePaint.alpha = alpha
            canvas.save()
            canvas.rotate(i * 30f, cx, cy)
            canvas.drawRoundRect(bladeRect, bladeRadius, bladeRadius, bladePaint)
            canvas.restore()
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        syncAnimation()
    }

    override fun onDetachedFromWindow() {
        animator?.cancel()
        super.onDetachedFromWindow()
    }

    override fun onVisibilityChanged(changedView: View, visibility: Int) {
        super.onVisibilityChanged(changedView, visibility)
        syncAnimation()
    }

    override fun onWindowVisibilityChanged(visibility: Int) {
        super.onWindowVisibilityChanged(visibility)
        syncAnimation()
    }

    private fun syncAnimation() {
        val a = animator ?: return
        val visible = isAttachedToWindow && visibility == VISIBLE && windowVisibility == VISIBLE
        if (visible) {
            if (!a.isStarted) a.start()
        } else if (a.isStarted) {
            a.cancel()
        }
    }
}
